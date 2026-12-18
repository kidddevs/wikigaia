#!/usr/bin/env node
/**
 * WikiGaia data pipeline - Music layer.
 *
 * Collects music creators (musicians, singers, composers, ...) per country,
 * with their genres, and classifies genres into display families:
 * Classical, Jazz, Rock, Pop, Hip-Hop, Folk, Global.
 *
 * Usage:
 *   node scripts/build-music.mjs                # full rebuild
 *   node scripts/build-music.mjs --only=KE,NG   # a subset
 *   node scripts/build-music.mjs --refresh      # ignore the local cache
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import {
  CACHE_DIR,
  OUT_DIR,
  chunk,
  commonsFile,
  countryAt,
  fetchCountries,
  loadCountryIndex,
  log,
  parseArgs,
  pool,
  qidOf,
  sparql,
  yearOf,
} from "./lib/core.mjs";

const opt = parseArgs();
const ONLY = opt
  .get("only")
  ?.split(",")
  .map((s) => s.trim().toUpperCase())
  .filter(Boolean);
const REFRESH = opt.has("refresh");
const CACHED_ONLY = opt.has("cached-only");
const CONCURRENCY = Number(opt.get("concurrency") ?? 4);
const THRESHOLD = Number(opt.get("threshold") ?? 12);
const EXACT = opt.has("exact");
const PER_COUNTRY = Number(opt.get("per-country") ?? 300);
const MUSIC_CACHE = path.join(CACHE_DIR, "music");

// Roots of the music occupations. Any occupation below one of these counts,
// so "gospel singer" or "benga musician" are included, not just the exact QID.
const MUSIC_OCC_ROOTS = [
  "Q639669", // musician
  "Q36834", // composer
  "Q177220", // singer
];

// Display family -> root genres.
const GENRE_ROOTS = {
  classical: ["Q9730"],
  jazz: ["Q8341", "Q9759"],
  rock: ["Q5741069", "Q11399"],
  pop: ["Q373342", "Q9778"],
  hiphop: ["Q11401", "Q131510"],
  folk: ["Q235858", "Q83440"],
  global: ["Q9794"],
};
// more specific families first: hip hop reaches pop through the tree,
// so it must be checked before pop
const GENRE_ORDER = ["classical", "jazz", "rock", "hiphop", "pop", "folk", "global"];

const GENRE_KEYWORDS = [
  ["classical", /\b(classical|opera|baroque|symphon|orchestr|chamber music|romantic)\b/i],
  ["jazz", /\b(jazz|blues|swing|bebop|ragtime)\b/i],
  ["rock", /\b(rock|metal|punk|grunge|alternative)\b/i],
  ["pop", /\b(pop|electronic|house|techno|disco|dance|synth|electro|trance|ambient|drum and bass)\b/i],
  ["hiphop", /\b(hip hop|hip-hop|rap|r&b|rhythm and blues|trap|soul)\b/i],
  ["folk", /\b(folk|country|bluegrass|americana|celtic|gospel)\b/i],
  ["global", /\b(afro|latin|salsa|samba|highlife|makossa|rumba|ra[iï]|reggae|calypso|bollywood|fado|flamenco|tango|cumbia|merengue|soukous|mbalax|kwaito|amapiano|kizomba|bikutsi|zouk|hula|gamelan|qawwali|ghazal|bossa|ska|dub|morna|sega|chimurenga|gnawa|maloya|arabic|khaliji|chanson|luk thung|mor lam|mugham|bolero|ranchera|vallenato|trova|choro|estrada|music of|mariachi|bachata|forr[oó]|pagode|sertanejo|milonga|sevdalinka|tarab|carnatic|hindustani|thumri|dhrupad)\b/i],
  ["classical", /\b(symphon|sonata|concerto|chamber|opera|orchestra|liturgical|chant)\b/i],
];

// Exact occupation QIDs: the subclass path is too expensive for the very
// largest countries, but an exact VALUES list is tractable there.
const EXACT_MUSIC_OCCS = [
  "Q639669", "Q177220", "Q36834", "Q158852", "Q1300248", "Q2252262", "Q488205",
  "Q753110", "Q183945", "Q855091", "Q486748", "Q1259917", "Q386854", "Q584301",
];

function exactMusicQuery(countryQid, threshold) {
  return `SELECT ?p ?coord ?dob ?s ?occ WHERE {
  ?p wdt:P31 wd:Q5; wdt:P19 ?place; wdt:P569 ?dob; wdt:P106 ?occ; wikibase:sitelinks ?s.
  ?place wdt:P17 wd:${countryQid}; wdt:P625 ?coord.
  VALUES ?occ { ${EXACT_MUSIC_OCCS.map((q) => "wd:" + q).join(" ")} }
  FILTER(?s >= ${threshold})
}`;
}

async function fetchExact(country) {
  const started = Date.now();
  try {
    const rows = await sparql(exactMusicQuery(country.qid, THRESHOLD), { retries: 2, timeout: 120000 });
    const all = aggregate(rows).sort((a, b) => b.score - a.score);
    const people = await enrichMusic(all.slice(0, PER_COUNTRY));
    log(
      country.iso + " " + country.name + ": " + people.length + " music people exact (" +
        ((Date.now() - started) / 1000).toFixed(0) + "s)",
    );
    return people;
  } catch (err) {
    log(country.iso + ": exact music failed (" + (err.message || err.name) + ")");
    return [];
  }
}

function musicQuery(countryQid, threshold = THRESHOLD) {
  return `SELECT ?p ?pLabel ?pDescription ?coord ?dob ?s ?occ ?occLabel ?genre ?genreLabel ?img ?article WHERE {
  ?p wdt:P31 wd:Q5; wdt:P19 ?place; wdt:P569 ?dob; wdt:P106 ?occ; wikibase:sitelinks ?s.
  ?place wdt:P17 wd:${countryQid}; wdt:P625 ?coord.
  VALUES ?root { ${MUSIC_OCC_ROOTS.map((q) => "wd:" + q).join(" ")} }
  ?occ wdt:P279* ?root.
  OPTIONAL { ?p wdt:P136 ?genre. }
  OPTIONAL { ?p wdt:P18 ?img. }
  OPTIONAL { ?article schema:about ?p; schema:isPartOf <https://en.wikipedia.org/>. }
  FILTER(?s >= ${threshold})
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}`;
}

function aggregate(rows) {
  const byId = new Map();
  for (const row of rows) {
    const id = qidOf(row.p.value);
    let person = byId.get(id);
    if (!person) {
      const m = row.coord.value.match(/Point\(([-\d.]+) ([-\d.]+)\)/);
      person = {
        id,
        name: row.pLabel?.value ?? id,
        desc: row.pDescription?.value ?? "",
        lat: m ? Number(m[2]) : null,
        lon: m ? Number(m[1]) : null,
        year: yearOf(row.dob.value),
        score: Number(row.s.value),
        occs: new Map(),
        genres: new Map(),
        img: null,
        wiki: null,
      };
      byId.set(id, person);
    }
    if (row.occ) person.occs.set(qidOf(row.occ.value), row.occLabel?.value ?? "");
    if (row.genre) person.genres.set(qidOf(row.genre.value), row.genreLabel?.value ?? "");
    if (!person.img && row.img) person.img = commonsFile(row.img.value);
    if (!person.wiki && row.article) person.wiki = row.article.value;
  }
  return [...byId.values()].filter(
    (p) =>
      p.lat !== null &&
      p.lon !== null &&
      p.year !== null &&
      p.year > -3000 &&
      p.year <= new Date().getFullYear(),
  );
}

/** Resolve genre QIDs to families, like occupations: tree first, keywords after. */
async function fetchGenreMap(genreIds) {
  const cacheFile = path.join(CACHE_DIR, "music-genres.json");
  let map = new Map();
  if (!REFRESH) {
    try {
      map = new Map(Object.entries(JSON.parse(await readFile(cacheFile, "utf8"))));
    } catch {}
  }
  const missing = [...genreIds].filter((id) => !map.has(id));
  if (!missing.length) {
    log("genre map: " + map.size + " cached");
    return map;
  }
  const roots = Object.values(GENRE_ROOTS).flat();
  const rootValues = roots.map((q) => "wd:" + q).join(" ");
  const catOfRoot = new Map();
  for (const [cat, list] of Object.entries(GENRE_ROOTS)) for (const q of list) catOfRoot.set(q, cat);

  const batches = chunk(missing, 120);
  let batchNo = 0;
  log("classifying " + missing.length + " genres in " + batches.length + " batches");
  await pool(batches, 4, async (ids) => {
    const n = ++batchNo;
    try {
      const rows = await sparql(
        "SELECT ?g ?root WHERE { VALUES ?g { " +
          ids.map((q) => "wd:" + q).join(" ") +
          " } VALUES ?root { " +
          rootValues +
          " } ?g wdt:P279* ?root. }",
        { timeout: 90000, retries: 2 },
      );
      const catsByGenre = new Map();
      for (const row of rows) {
        const cat = catOfRoot.get(qidOf(row.root.value));
        if (!cat) continue;
        const set = catsByGenre.get(qidOf(row.g.value)) ?? new Set();
        set.add(cat);
        catsByGenre.set(qidOf(row.g.value), set);
      }
      for (const id of ids) {
        const cats = catsByGenre.get(id);
        map.set(id, cats ? GENRE_ORDER.find((c) => cats.has(c)) ?? "other" : "other");
      }
      log("  genres " + n + "/" + batches.length);
    } catch (err) {
      log("  genre batch " + n + " failed (" + (err.message || err.name) + ")");
    }
  });
  await writeFile(cacheFile, JSON.stringify(Object.fromEntries(map)));
  return map;
}

function categorize(genres, genreMap) {
  const counts = new Map();
  for (const [qid, label] of genres) {
    const cats = new Set();
    const fromTree = genreMap.get(qid);
    if (fromTree && fromTree !== "other") cats.add(fromTree);
    else {
      for (const [cat, re] of GENRE_KEYWORDS) if (re.test(label)) cats.add(cat);
    }
    if (!cats.size) cats.add("other");
    for (const cat of cats) counts.set(cat, (counts.get(cat) ?? 0) + 1);
  }
  if (!counts.size) counts.set("other", 1);
  return [...counts.entries()]
    .sort((a, b) => {
      const ao = a[0] === "other" ? 1 : 0;
      const bo = b[0] === "other" ? 1 : 0;
      return ao - bo || b[1] - a[1] || GENRE_ORDER.indexOf(a[0]) - GENRE_ORDER.indexOf(b[0]);
    })
    .map(([cat]) => cat);
}

/**
 * Lean path for countries whose full query exceeds the WDQS limit.
 * Bare rows first, then enrichment for the top people only.
 */
function liteMusicQuery(countryQid, threshold) {
  return `SELECT ?p ?coord ?dob ?s ?occ ?genre WHERE {
  ?p wdt:P31 wd:Q5; wdt:P19 ?place; wdt:P569 ?dob; wdt:P106 ?occ; wikibase:sitelinks ?s.
  ?place wdt:P17 wd:${countryQid}; wdt:P625 ?coord.
  VALUES ?root { ${MUSIC_OCC_ROOTS.map((q) => "wd:" + q).join(" ")} }
  ?occ wdt:P279* ?root.
  OPTIONAL { ?p wdt:P136 ?genre. }
  FILTER(?s >= ${threshold})
}`;
}

/**
 * Enriches the top people with labels, occupations, genres, image and article.
 * Split into small queries: joining several multi-valued properties in one
 * OPTIONAL block multiplies rows explosively and times out.
 */
async function enrichMusic(people) {
  const byId = new Map(people.map((p) => [p.id, p]));
  const label = ' SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } ';
  for (const ids of chunk(people.map((p) => p.id), 150)) {
    const values = ids.map((id) => "wd:" + id).join(" ");
    const [labels, occs, genreRows, media] = await Promise.allSettled([
      sparql("SELECT ?p ?pLabel ?pDescription WHERE { VALUES ?p { " + values + " }" + label + "}", { retries: 2, timeout: 90000 }),
      sparql("SELECT ?p ?occ ?occLabel WHERE { VALUES ?p { " + values + " } ?p wdt:P106 ?occ." + label + "}", { retries: 2, timeout: 90000 }),
      sparql("SELECT ?p ?genre ?genreLabel WHERE { VALUES ?p { " + values + " } ?p wdt:P136 ?genre." + label + "}", { retries: 2, timeout: 90000 }),
      sparql(
        "SELECT ?p (SAMPLE(?img) AS ?img) (SAMPLE(?article) AS ?article) WHERE { VALUES ?p { " +
          values +
          " } OPTIONAL { ?p wdt:P18 ?img. } OPTIONAL { ?article schema:about ?p; schema:isPartOf <https://en.wikipedia.org/>. } } GROUP BY ?p",
        { retries: 2, timeout: 90000 },
      ),
    ]).then((rs) => rs.map((r) => (r.status === "fulfilled" ? r.value : [])));

    for (const row of labels) {
      const p = byId.get(qidOf(row.p.value));
      if (!p) continue;
      if (row.pLabel?.value) p.name = row.pLabel.value;
      if (row.pDescription?.value && !p.desc) p.desc = row.pDescription.value;
    }
    for (const row of occs) {
      const p = byId.get(qidOf(row.p.value));
      if (p && row.occ) p.occs.set(qidOf(row.occ.value), row.occLabel?.value ?? p.occs.get(qidOf(row.occ.value)) ?? "");
    }
    for (const row of genreRows) {
      const p = byId.get(qidOf(row.p.value));
      if (p && row.genre) p.genres.set(qidOf(row.genre.value), row.genreLabel?.value ?? p.genres.get(qidOf(row.genre.value)) ?? "");
    }
    for (const row of media) {
      const p = byId.get(qidOf(row.p.value));
      if (!p) continue;
      if (!p.img && row.img) p.img = commonsFile(row.img.value);
      if (!p.wiki && row.article) p.wiki = row.article.value;
    }
    if (!labels.length) log("  music enrichment batch incomplete");
  }
  return people;
}
const serialize = (people) =>
  people.map((p) => ({ ...p, occs: [...p.occs], genres: [...p.genres] }));
const revive = (people) =>
  people.map((p) => ({ ...p, occs: new Map(p.occs), genres: new Map(p.genres) }));

async function fetchCountryMusic(country) {
  const cacheFile = path.join(MUSIC_CACHE, country.iso + ".json");
  if (!REFRESH) {
    try {
      const cached = JSON.parse(await readFile(cacheFile, "utf8"));
      return revive(cached.people);
    } catch {}
  }
  if (CACHED_ONLY) return [];
  if (EXACT) {
    const people = await fetchExact(country);
    if (people.length) await writeFile(cacheFile, JSON.stringify({ country: country.name, people: serialize(people) }));
    return people;
  }
  const started = Date.now();
  // Big countries can blow the WDQS limit at the low threshold; retry with a
  // higher one - the output is capped per country anyway.
  for (const threshold of [THRESHOLD, 30, 60, 120]) {
    try {
      const rows = await sparql(musicQuery(country.qid, threshold), { retries: 2, timeout: 120000 });
      const people = aggregate(rows);
      log(
        country.iso + " " + country.name + ": " + people.length + " music people (s>=" +
          threshold + ", " + ((Date.now() - started) / 1000).toFixed(0) + "s)",
      );
      await writeFile(cacheFile, JSON.stringify({ country: country.name, people: serialize(people) }));
      return people;
    } catch (err) {
      log(country.iso + ": music s>=" + threshold + " failed (" + (err.message || err.name) + ")");
    }
  }
  log(country.iso + ": thresholds exhausted, trying lite path");
  try {
    const rows = await sparql(liteMusicQuery(country.qid, THRESHOLD), { retries: 2, timeout: 120000 });
    const all = aggregate(rows).sort((a, b) => b.score - a.score);
    const people = await enrichMusic(all.slice(0, PER_COUNTRY));
    log(country.iso + " " + country.name + ": " + people.length + " music people lite");
    if (people.length) await writeFile(cacheFile, JSON.stringify({ country: country.name, people: serialize(people) }));
    return people;
  } catch (err) {
    log(country.iso + ": music lite failed (" + (err.message || err.name) + "), trying exact occupations");
    const people = await fetchExact(country);
    if (people.length) await writeFile(cacheFile, JSON.stringify({ country: country.name, people: serialize(people) }));
    return people;
  }
}

async function main() {
  const started = Date.now();
  await mkdir(OUT_DIR, { recursive: true });
  await mkdir(MUSIC_CACHE, { recursive: true });

  let countryIndex = null;
  try {
    const geojson = JSON.parse(await readFile(path.join(OUT_DIR, "countries.geojson"), "utf8"));
    countryIndex = loadCountryIndex(geojson);
  } catch {
    log("countries.geojson missing - run the people pipeline first for country assignment");
  }

  const countries = await fetchCountries();
  const targets = ONLY ? countries.filter((c) => ONLY.includes(c.iso)) : countries;
  log("querying " + targets.length + " countries for music (concurrency " + CONCURRENCY + ")");
  const perCountry = await pool(targets, CONCURRENCY, fetchCountryMusic);

  const raw = [];
  const seen = new Set();
  for (let i = 0; i < targets.length; i++) {
    for (const p of perCountry[i] ?? []) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      raw.push({ ...p, sourceCountry: targets[i].name });
    }
  }

  const genreMap = await fetchGenreMap(new Set(raw.flatMap((p) => [...p.genres.keys()])));
  const people = raw.map((p) => {
    let cats = categorize(p.genres, genreMap);
    if (cats.length === 1 && cats[0] === "other") {
      // no genre data: fall back to words in the occupation, e.g. "jazz pianist"
      const occText = [...p.occs.values()].join(" ");
      const fromOcc = [];
      for (const [cat, re] of GENRE_KEYWORDS) if (re.test(occText)) fromOcc.push(cat);
      if (fromOcc.length) cats = fromOcc;
    }
    return {
      id: p.id,
      name: p.name,
      desc: p.desc.length > 140 ? p.desc.slice(0, 137) + "..." : p.desc,
      lat: p.lat,
      lon: p.lon,
      country: (countryIndex && countryAt(countryIndex, p.lat, p.lon)) ?? p.sourceCountry,
      year: p.year,
      score: p.score,
      cats,
      genres: [...p.genres.values()].slice(0, 6),
      occ: [...p.occs.values()][0] ?? "",
      img: p.img,
      wiki: p.wiki,
    };
  });

  // entries Wikidata has no English label for would render as bare QIDs
  const named = people.filter((p) => p.name !== p.id);
  const byName = new Map();
  for (const p of named) {
    const list = byName.get(p.country) ?? [];
    list.push(p);
    byName.set(p.country, list);
  }
  const capped = [];
  for (const list of byName.values()) {
    list.sort((a, b) => b.score - a.score);
    capped.push(...list.slice(0, PER_COUNTRY));
  }
  capped.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));

  await writeFile(
    path.join(OUT_DIR, "music.json"),
    JSON.stringify({
      v: 1,
      generated: new Date().toISOString(),
      source: "Wikidata Query Service - music creators with genres and coordinates",
      count: capped.length,
      people: capped,
    }),
  );
  log(
    "done: " + capped.length + " music people, " + byName.size + " countries, " +
      ((Date.now() - started) / 1000).toFixed(0) + "s",
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});