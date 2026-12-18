#!/usr/bin/env node
/**
 * WikiGaia data pipeline - Gaming layer.
 *
 * Collects video game studios (by headquarters) and gaming people (esports
 * players, streamers, designers, programmers) per country.
 *
 * Usage:
 *   node scripts/build-gaming.mjs                # full rebuild
 *   node scripts/build-gaming.mjs --only=KE,NG   # a subset
 *   node scripts/build-gaming.mjs --refresh      # ignore the local cache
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
const CONCURRENCY = Number(opt.get("concurrency") ?? 4);
const THRESHOLD = Number(opt.get("threshold") ?? 10);
const PER_COUNTRY = Number(opt.get("per-country") ?? 300);
const GAME_CACHE = path.join(CACHE_DIR, "gaming");

// Occupation roots for gaming people.
const PEOPLE_ROOTS = {
  esports: ["Q4379701"], // professional gamer
  makers: ["Q18882335", "Q863368"], // video game designer, game programmer
  creators: ["Q57414145"], // online streamer
};
const PEOPLE_ORDER = ["esports", "makers", "creators"];

// Organisation classes: video game developer / publisher.
const ORG_CLASSES = ["Q210167", "Q1137109"];

const KEYWORD_CATS = [
  ["esports", /\b(esport|professional gamer|gamer|speedrun)/i],
  ["creators", /\b(streamer|youtuber|influencer|content creator|twitch)/i],
  ["makers", /\b(game designer|game programmer|game developer|game director|level designer)/i],
];

function peopleQuery(countryQid, threshold) {
  return `SELECT ?p ?pLabel ?pDescription ?coord ?dob ?s ?occ ?occLabel ?img ?article WHERE {
  ?p wdt:P31 wd:Q5; wdt:P19 ?place; wdt:P569 ?dob; wdt:P106 ?occ; wikibase:sitelinks ?s.
  ?place wdt:P17 wd:${countryQid}; wdt:P625 ?coord.
  VALUES ?root { ${Object.values(PEOPLE_ROOTS).flat().map((q) => "wd:" + q).join(" ")} }
  ?occ wdt:P279* ?root.
  OPTIONAL { ?p wdt:P18 ?img. }
  OPTIONAL { ?article schema:about ?p; schema:isPartOf <https://en.wikipedia.org/>. }
  FILTER(?s >= ${threshold})
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}`;
}

function orgQuery(countryQid, threshold) {
  return `SELECT ?p ?pLabel ?pDescription ?coord ?inception ?s ?img ?article WHERE {
  ?p wdt:P31/wdt:P279* ?class; wdt:P159 ?hq; wikibase:sitelinks ?s.
  VALUES ?class { ${ORG_CLASSES.map((q) => "wd:" + q).join(" ")} }
  ?hq wdt:P625 ?coord; wdt:P17 wd:${countryQid}.
  OPTIONAL { ?p wdt:P571 ?inception. }
  OPTIONAL { ?p wdt:P18 ?img. }
  OPTIONAL { ?article schema:about ?p; schema:isPartOf <https://en.wikipedia.org/>. }
  FILTER(?s >= ${threshold})
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}`;
}

const coordOf = (value) => {
  const m = value.match(/Point\(([-\d.]+) ([-\d.]+)\)/);
  return m ? { lon: Number(m[1]), lat: Number(m[2]) } : { lon: null, lat: null };
};

function aggregatePeople(rows) {
  const byId = new Map();
  for (const row of rows) {
    const id = qidOf(row.p.value);
    let person = byId.get(id);
    if (!person) {
      const { lat, lon } = coordOf(row.coord.value);
      person = {
        id,
        kind: "person",
        name: row.pLabel?.value ?? id,
        desc: row.pDescription?.value ?? "",
        lat,
        lon,
        year: yearOf(row.dob.value),
        score: Number(row.s.value),
        occs: new Map(),
        img: null,
        wiki: null,
      };
      byId.set(id, person);
    }
    if (row.occ) person.occs.set(qidOf(row.occ.value), row.occLabel?.value ?? "");
    if (!person.img && row.img) person.img = commonsFile(row.img.value);
    if (!person.wiki && row.article) person.wiki = row.article.value;
  }
  return [...byId.values()].filter((p) => p.lat !== null && p.lon !== null && p.year !== null);
}

function aggregateOrgs(rows) {
  const byId = new Map();
  for (const row of rows) {
    const id = qidOf(row.p.value);
    if (byId.has(id)) continue;
    const { lat, lon } = coordOf(row.coord.value);
    byId.set(id, {
      id,
      kind: "org",
      name: row.pLabel?.value ?? id,
      desc: row.pDescription?.value ?? "",
      lat,
      lon,
      year: row.inception ? yearOf(row.inception.value) : null,
      score: Number(row.s.value),
      occs: new Map([["studio", "game studio"]]),
      img: row.img ? commonsFile(row.img.value) : null,
      wiki: row.article?.value ?? null,
    });
  }
  return [...byId.values()].filter((p) => p.lat !== null && p.lon !== null && p.year !== null);
}

async function fetchCategoryMap(occIds) {
  const cacheFile = path.join(CACHE_DIR, "gaming-occupations.json");
  let map = new Map();
  if (!REFRESH) {
    try {
      map = new Map(Object.entries(JSON.parse(await readFile(cacheFile, "utf8"))));
    } catch {}
  }
  const missing = [...occIds].filter((id) => !map.has(id));
  if (!missing.length) {
    log("gaming occupation map: " + map.size + " cached");
    return map;
  }
  const roots = Object.values(PEOPLE_ROOTS).flat();
  const rootValues = roots.map((q) => "wd:" + q).join(" ");
  const catOfRoot = new Map();
  for (const [cat, list] of Object.entries(PEOPLE_ROOTS)) for (const q of list) catOfRoot.set(q, cat);
  const batches = chunk(missing, 120);
  let n = 0;
  log("classifying " + missing.length + " gaming occupations in " + batches.length + " batches");
  await pool(batches, 4, async (ids) => {
    const no = ++n;
    try {
      const rows = await sparql(
        "SELECT ?o ?root WHERE { VALUES ?o { " +
          ids.map((q) => "wd:" + q).join(" ") +
          " } VALUES ?root { " +
          rootValues +
          " } ?o wdt:P279* ?root. }",
        { timeout: 90000, retries: 2 },
      );
      const byOcc = new Map();
      for (const row of rows) {
        const cat = catOfRoot.get(qidOf(row.root.value));
        if (!cat) continue;
        const set = byOcc.get(qidOf(row.o.value)) ?? new Set();
        set.add(cat);
        byOcc.set(qidOf(row.o.value), set);
      }
      for (const id of ids) {
        const cats = byOcc.get(id);
        map.set(id, cats ? PEOPLE_ORDER.find((c) => cats.has(c)) ?? "other" : "other");
      }
      log("  gaming occupations " + no + "/" + batches.length);
    } catch (err) {
      log("  gaming occupation batch " + no + " failed (" + (err.message || err.name) + ")");
    }
  });
  await writeFile(cacheFile, JSON.stringify(Object.fromEntries(map)));
  return map;
}

function categorize(occs, occMap) {
  const counts = new Map();
  for (const [qid, label] of occs) {
    const cats = new Set();
    if (qid === "studio") cats.add("studios");
    else {
      const fromTree = occMap.get(qid);
      if (fromTree && fromTree !== "other") cats.add(fromTree);
      else for (const [cat, re] of KEYWORD_CATS) if (re.test(label)) cats.add(cat);
    }
    if (!cats.size) cats.add("other");
    for (const cat of cats) counts.set(cat, (counts.get(cat) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => {
      const ao = a[0] === "other" ? 1 : 0;
      const bo = b[0] === "other" ? 1 : 0;
      return ao - bo || b[1] - a[1];
    })
    .map(([cat]) => cat);
}

const serialize = (people) => people.map((p) => ({ ...p, occs: [...p.occs] }));
const revive = (people) => people.map((p) => ({ ...p, occs: new Map(p.occs) }));

async function fetchCountryGaming(country) {
  const cacheFile = path.join(GAME_CACHE, country.iso + ".json");
  if (!REFRESH) {
    try {
      const cached = JSON.parse(await readFile(cacheFile, "utf8"));
      return revive(cached.people);
    } catch {}
  }
  const started = Date.now();
  const collected = new Map();
  for (const threshold of [THRESHOLD, 30, 60]) {
    try {
      const rows = await sparql(peopleQuery(country.qid, threshold), { retries: 2, timeout: 120000 });
      for (const p of aggregatePeople(rows)) collected.set(p.id, p);
      break;
    } catch (err) {
      log(country.iso + ": gaming people s>=" + threshold + " failed (" + (err.message || err.name) + ")");
    }
  }
  for (const threshold of [THRESHOLD, 30, 60]) {
    try {
      const rows = await sparql(orgQuery(country.qid, threshold), { retries: 2, timeout: 120000 });
      for (const p of aggregateOrgs(rows)) collected.set(p.id, p);
      break;
    } catch (err) {
      log(country.iso + ": gaming studios s>=" + threshold + " failed (" + (err.message || err.name) + ")");
    }
  }
  const people = [...collected.values()];
  log(
    country.iso + " " + country.name + ": " + people.length + " gaming entries (" +
      ((Date.now() - started) / 1000).toFixed(0) + "s)",
  );
  await writeFile(cacheFile, JSON.stringify({ country: country.name, people: serialize(people) }));
  return people;
}

async function main() {
  const started = Date.now();
  await mkdir(OUT_DIR, { recursive: true });
  await mkdir(GAME_CACHE, { recursive: true });

  let countryIndex = null;
  try {
    const geojson = JSON.parse(await readFile(path.join(OUT_DIR, "countries.geojson"), "utf8"));
    countryIndex = loadCountryIndex(geojson);
  } catch {
    log("countries.geojson missing - country assignment falls back to the queried country");
  }

  const countries = await fetchCountries();
  const targets = ONLY ? countries.filter((c) => ONLY.includes(c.iso)) : countries;
  log("querying " + targets.length + " countries for gaming (concurrency " + CONCURRENCY + ")");
  const perCountry = await pool(targets, CONCURRENCY, fetchCountryGaming);

  const raw = [];
  const seen = new Set();
  for (let i = 0; i < targets.length; i++) {
    for (const p of perCountry[i] ?? []) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      raw.push({ ...p, sourceCountry: targets[i].name });
    }
  }

  const occMap = await fetchCategoryMap(new Set(raw.filter((p) => p.kind !== "org").flatMap((p) => [...p.occs.keys()])));
  const people = raw.map((p) => {
    const cats = categorize(p.occs, occMap);
    return {
      id: p.id,
      kind: p.kind,
      name: p.name,
      desc: p.desc.length > 140 ? p.desc.slice(0, 137) + "..." : p.desc,
      lat: p.lat,
      lon: p.lon,
      country: (countryIndex && countryAt(countryIndex, p.lat, p.lon)) ?? p.sourceCountry,
      year: p.year,
      score: p.score,
      cats,
      occ: [...p.occs.values()][0] ?? "",
      img: p.img,
      wiki: p.wiki,
    };
  });

  const byName = new Map();
  for (const p of people) {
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
    path.join(OUT_DIR, "gaming.json"),
    JSON.stringify({
      v: 1,
      generated: new Date().toISOString(),
      source: "Wikidata Query Service - game studios, esports players, streamers and makers",
      count: capped.length,
      people: capped,
    }),
  );
  log(
    "done: " + capped.length + " gaming entries, " + byName.size + " countries, " +
      ((Date.now() - started) / 1000).toFixed(0) + "s",
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});