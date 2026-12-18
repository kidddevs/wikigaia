#!/usr/bin/env node
/**
 * WikiGaia data pipeline - People layer.
 *
 * Queries Wikidata country by country for people with a birthplace that has
 * coordinates, keeps the ones with enough Wikipedia sitelinks to count as
 * notable, maps their occupations onto display categories, assigns each person
 * to a country polygon, caps per country and writes public/data/people.json.
 *
 * Usage:
 *   node scripts/build-data.mjs                  # full rebuild
 *   node scripts/build-data.mjs --only=KE,NG     # a subset
 *   node scripts/build-data.mjs --refresh        # ignore the local cache
 *
 * Options: --threshold=25 --per-country=300 --concurrency=4
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { feature } from "topojson-client";
import {
  CACHE_DIR,
  OUT_DIR,
  ROOT,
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
const ONLY = opt.get("only")
  ?.split(",")
  .map((s) => s.trim().toUpperCase())
  .filter(Boolean);
const REFRESH = opt.has("refresh");
const LITE = opt.has("lite");
const TAIL = opt.has("tail");
const CACHED_ONLY = opt.has("cached-only");
const TAIL_THRESHOLD = Number(opt.get("tail-threshold") ?? 15);
const CONCURRENCY = Number(opt.get("concurrency") ?? 4);
const THRESHOLD = Number(opt.get("threshold") ?? 25);
const PER_COUNTRY = Number(opt.get("per-country") ?? 300);

/* ------------------------------------------------------------- categories */

// Display category -> root occupations. Subclasses are resolved from Wikidata.
const CATEGORY_ROOTS = {
  leadership: ["Q82955", "Q116", "Q189290", "Q193391", "Q3242115"],
  science: ["Q901", "Q170790", "Q169470", "Q593644", "Q864503", "Q39631", "Q11063", "Q81096", "Q205375"],
  sports: ["Q2066131", "Q10873124"],
  culture: ["Q483501", "Q33999", "Q177220", "Q639669", "Q36834", "Q36180", "Q49757", "Q42973", "Q33231", "Q2526255"],
  business: ["Q43845", "Q131524"],
  thought: ["Q4964182", "Q1234713", "Q2306091", "Q188094"],
  exploration: ["Q11900058"],
};
const CATEGORY_ORDER = ["leadership", "science", "sports", "culture", "business", "thought", "exploration"];

// Fallback when an occupation is not in the tree (or the tree fetch fails).
const KEYWORD_CATS = [
  ["sports", /\b(footballer|athlete|sport|chess|olympic|boxer|wrestler|cricketer|cyclist|racing driver|swimmer|tennis|basketball|baseball|rugby|goalkeeper|martial artist)\b/i],
  ["science", /\b(scientist|physicist|chemist|mathematician|biologist|physician|astronomer|engineer|inventor|botanist|zoologist|geologist|psychologist|anthropologist|archaeologist|economist)\b/i],
  ["culture", /\b(painter|writer|poet|novelist|actor|actress|singer|musician|composer|architect|photographer|sculptor|film director|dramatist|journalist|dancer|opera|author)\b/i],
  ["leadership", /\b(politician|president|prime minister|king|queen|monarch|emperor|general|military|diplomat|revolutionary|statesman|governor|minister|activist)\b/i],
  ["business", /\b(businessperson|entrepreneur|industrialist|banker|executive)\b/i],
  ["thought", /\b(philosopher|theologian|priest|bishop|imam|rabbi|monk|sociologist|historian|educator)\b/i],
  ["exploration", /\b(explorer|astronaut|navigator)\b/i],
];

/**
 * Classify only the occupations that actually occur in the collected people.
 * The full occupation tree is enormous and times out; a bounded VALUES set is
 * fast and enough.
 */
async function fetchOccupationMap(occIds) {
  const cacheFile = path.join(CACHE_DIR, "occupations.json");
  let map = new Map();
  if (!REFRESH) {
    try {
      map = new Map(Object.entries(JSON.parse(await readFile(cacheFile, "utf8"))));
    } catch {}
  }
  const missing = [...occIds].filter((id) => !map.has(id));
  if (!missing.length) {
    log("occupation map: " + map.size + " cached");
    return map;
  }
  const roots = Object.values(CATEGORY_ROOTS).flat();
  const rootValues = roots.map((q) => "wd:" + q).join(" ");
  const catOfRoot = new Map();
  for (const [cat, list] of Object.entries(CATEGORY_ROOTS)) for (const q of list) catOfRoot.set(q, cat);

  const batches = chunk(missing, 120);
  let batchNo = 0;
  log("classifying " + missing.length + " occupations in " + batches.length + " batches");
  await pool(batches, 4, async (ids) => {
    const n = ++batchNo;
    try {
      const rows = await sparql(
        "SELECT ?occ ?root WHERE { VALUES ?occ { " +
          ids.map((q) => "wd:" + q).join(" ") +
          " } VALUES ?root { " +
          rootValues +
          " } ?occ wdt:P279* ?root. }",
        { timeout: 90000, retries: 2 },
      );
      const catsByOcc = new Map();
      for (const row of rows) {
        const cat = catOfRoot.get(qidOf(row.root.value));
        if (!cat) continue;
        const set = catsByOcc.get(qidOf(row.occ.value)) ?? new Set();
        set.add(cat);
        catsByOcc.set(qidOf(row.occ.value), set);
      }
      for (const id of ids) {
        const cats = catsByOcc.get(id);
        map.set(id, cats ? CATEGORY_ORDER.find((c) => cats.has(c)) ?? "other" : "other");
      }
      log("  occupations " + n + "/" + batches.length);
    } catch (err) {
      log("  occupation batch " + n + " failed (" + (err.name || err.message) + ")");
    }
  });
  await writeFile(cacheFile, JSON.stringify(Object.fromEntries(map)));
  return map;
}

/**
 * Categorises a person from their occupations. A category's weight is the
 * number of occupations that fall into it, so a writer with one tangential
 * science occupation still reads as a writer. Ties follow CATEGORY_ORDER.
 */
function categorize(occs, occMap) {
  const counts = new Map();
  for (const [qid, label] of occs) {
    const cats = new Set();
    const fromTree = occMap.get(qid);
    if (fromTree && fromTree !== "other") cats.add(fromTree);
    else {
      for (const [cat, re] of KEYWORD_CATS) if (re.test(label)) cats.add(cat);
    }
    if (!cats.size) cats.add("other");
    for (const cat of cats) counts.set(cat, (counts.get(cat) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => {
      // a real calling always beats the "other" bucket, whatever its count
      const ao = a[0] === "other" ? 1 : 0;
      const bo = b[0] === "other" ? 1 : 0;
      return (
        ao - bo ||
        b[1] - a[1] ||
        CATEGORY_ORDER.indexOf(a[0]) - CATEGORY_ORDER.indexOf(b[0])
      );
    })
    .map(([cat]) => cat);
}

/* ----------------------------------------------------------------- people */

function peopleQuery(countryQid, filter) {
  return `SELECT ?p ?pLabel ?pDescription ?coord ?dob ?s ?occ ?occLabel ?img ?article WHERE {
  ?p wdt:P31 wd:Q5; wdt:P19 ?place; wdt:P569 ?dob; wdt:P106 ?occ; wikibase:sitelinks ?s.
  ?place wdt:P17 wd:${countryQid}; wdt:P625 ?coord.
  OPTIONAL { ?p wdt:P18 ?img. }
  OPTIONAL { ?article schema:about ?p; schema:isPartOf <https://en.wikipedia.org/>. }
  FILTER(${filter})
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
        img: null,
        wiki: null,
      };
      byId.set(id, person);
    }
    if (row.occ) person.occs.set(qidOf(row.occ.value), row.occLabel?.value ?? "");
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

/**
 * Lean path for countries whose full query exceeds the WDQS limit (the US).
 * Fetch bare rows without the label service, keep the top people and enrich
 * just those in a second, tiny query.
 */
function litePeopleQuery(countryQid, filter) {
  return `SELECT ?p ?coord ?dob ?s ?occ WHERE {
  ?p wdt:P31 wd:Q5; wdt:P19 ?place; wdt:P569 ?dob; wdt:P106 ?occ; wikibase:sitelinks ?s.
  ?place wdt:P17 wd:${countryQid}; wdt:P625 ?coord.
  FILTER(${filter})
}`;
}

function aggregateLite(rows) {
  const byId = new Map();
  for (const row of rows) {
    const id = qidOf(row.p.value);
    let person = byId.get(id);
    if (!person) {
      const m = row.coord.value.match(/Point\(([-\d.]+) ([-\d.]+)\)/);
      person = {
        id,
        name: id,
        desc: "",
        lat: m ? Number(m[2]) : null,
        lon: m ? Number(m[1]) : null,
        year: yearOf(row.dob.value),
        score: Number(row.s.value),
        occs: new Map(),
        img: null,
        wiki: null,
      };
      byId.set(id, person);
    }
    if (row.occ) person.occs.set(qidOf(row.occ.value), "");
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

async function enrichPeople(people) {
  const byId = new Map(people.map((p) => [p.id, p]));
  for (const ids of chunk(people.map((p) => p.id), 150)) {
    try {
      const rows = await sparql(
        "SELECT ?p ?pLabel ?pDescription ?occ ?occLabel ?img ?article WHERE { VALUES ?p { " +
          ids.map((id) => "wd:" + id).join(" ") +
          ' } OPTIONAL { ?p wdt:P18 ?img. } OPTIONAL { ?article schema:about ?p; schema:isPartOf <https://en.wikipedia.org/>. } OPTIONAL { ?p wdt:P106 ?occ. } SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }',
        { retries: 3, timeout: 90000 },
      );
      for (const row of rows) {
        const p = byId.get(qidOf(row.p.value));
        if (!p) continue;
        if (row.pLabel?.value) p.name = row.pLabel.value;
        if (row.pDescription?.value && !p.desc) p.desc = row.pDescription.value;
        if (row.occ) {
          const q = qidOf(row.occ.value);
          if (p.occs.has(q)) p.occs.set(q, row.occLabel?.value ?? "");
        }
        if (!p.img && row.img) p.img = commonsFile(row.img.value);
        if (!p.wiki && row.article) p.wiki = row.article.value;
      }
    } catch (err) {
      log("  enrichment failed (" + (err.message || err.name) + ")");
    }
  }
  return people;
}

async function fetchCountryLite(country) {
  for (const threshold of [THRESHOLD, 50, 100, 200]) {
    const started = Date.now();
    try {
      const rows = await sparql(litePeopleQuery(country.qid, "?s >= " + threshold), { retries: 2, timeout: 120000 });
      const all = aggregateLite(rows).sort((a, b) => b.score - a.score);
      const people = await enrichPeople(all.slice(0, PER_COUNTRY));
      log(
        country.iso + " " + country.name + ": " + people.length + " people lite (s>=" + threshold + ", " +
          ((Date.now() - started) / 1000).toFixed(0) + "s)",
      );
      return people;
    } catch (err) {
      log(country.iso + ": lite s>=" + threshold + " failed (" + (err.message || err.name) + ")");
    }
  }
  return [];
}

const serializePeople = (people) => people.map((p) => ({ ...p, occs: [...p.occs] }));
const revivePeople = (people) => people.map((p) => ({ ...p, occs: new Map(p.occs) }));

/**
 * Long tail: the [TAIL_THRESHOLD, THRESHOLD) sitelinks band. Cached separately
 * so it can be added to an existing snapshot without re-querying everything.
 */
async function fetchCountryTail(country) {
  const cacheFile = path.join(CACHE_DIR, country.iso + ".tail" + TAIL_THRESHOLD + ".json");
  if (!REFRESH) {
    try {
      const cached = JSON.parse(await readFile(cacheFile, "utf8"));
      return revivePeople(cached.people);
    } catch {}
  }
  const filter = "?s >= " + TAIL_THRESHOLD + " && ?s < " + THRESHOLD;
  let people = [];
  try {
    const rows = await sparql(peopleQuery(country.qid, filter), { retries: 2, timeout: 120000 });
    people = aggregate(rows);
    log(country.iso + " tail: " + people.length + " people");
  } catch {
    try {
      const rows = await sparql(litePeopleQuery(country.qid, filter), { retries: 2, timeout: 120000 });
      const all = aggregateLite(rows).sort((a, b) => b.score - a.score);
      people = await enrichPeople(all.slice(0, PER_COUNTRY));
      log(country.iso + " tail lite: " + people.length + " people");
    } catch (err) {
      log(country.iso + ": tail failed (" + (err.message || err.name) + ")");
    }
  }
  if (people.length) {
    await writeFile(cacheFile, JSON.stringify({ country: country.name, people: serializePeople(people) }));
  }
  return people;
}

async function fetchCountryPeople(country) {
  const cacheFile = path.join(CACHE_DIR, country.iso + ".json");
  if (!REFRESH) {
    try {
      const cached = JSON.parse(await readFile(cacheFile, "utf8"));
      return revivePeople(cached.people);
    } catch {}
  }

  if (CACHED_ONLY) return [];

  if (LITE) {
    const people = await fetchCountryLite(country);
    if (people.length) await writeFile(cacheFile, JSON.stringify({ country: country.name, people: serializePeople(people) }));
    return people;
  }

  const started = Date.now();
  try {
    const rows = await sparql(peopleQuery(country.qid, "?s >= " + THRESHOLD), {
      retries: 2,
      timeout: 120000,
    });
    const people = aggregate(rows);
    log(country.iso + " " + country.name + ": " + people.length + " people (" + ((Date.now() - started) / 1000).toFixed(0) + "s)");
    await writeFile(cacheFile, JSON.stringify({ country: country.name, people: serializePeople(people) }));
    return people;
  } catch (err) {
    log(country.iso + ": full query failed (" + (err.name || err.message) + "), trying sitelink bands");
  }

  // Descending bands: the most notable people come first, and since the
  // output is capped per country we can stop before touching the huge low
  // bands (which is where big countries usually time out).
  const byId = new Map();
  const bands = [
    [200, null],
    [100, 200],
    [50, 100],
    [THRESHOLD, 50],
  ];
  for (const [min, max] of bands) {
    if (byId.size >= PER_COUNTRY) break;
    try {
      const filter = max ? "?s >= " + min + " && ?s < " + max : "?s >= " + min;
      const rows = await sparql(peopleQuery(country.qid, filter), { retries: 2, timeout: 120000 });
      for (const p of aggregate(rows)) byId.set(p.id, p);
      log(country.iso + ": band " + min + "-" + (max ?? "inf") + " -> " + byId.size + " people");
    } catch (err) {
      log(country.iso + ": band " + min + "-" + (max ?? "inf") + " failed");
    }
  }
  let people = [...byId.values()];
  if (!people.length) {
    log(country.iso + ": bands exhausted, trying lite path");
    people = await fetchCountryLite(country);
  }
  log(country.iso + " " + country.name + ": " + people.length + " people via fallback (" + ((Date.now() - started) / 1000).toFixed(0) + "s)");
  if (people.length) await writeFile(cacheFile, JSON.stringify({ country: country.name, people: serializePeople(people) }));
  return people;
}

/* -------------------------------------------------------------------- main */

async function main() {
  const started = Date.now();
  await mkdir(OUT_DIR, { recursive: true });
  await mkdir(CACHE_DIR, { recursive: true });

  const topo = JSON.parse(await readFile(path.join(ROOT, "scripts/assets/countries-110m.json"), "utf8"));
  const geojson = feature(topo, topo.objects.countries);
  await writeFile(path.join(OUT_DIR, "countries.geojson"), JSON.stringify(geojson));
  const countryIndex = loadCountryIndex(geojson);

  const countries = await fetchCountries();
  const targets = ONLY ? countries.filter((c) => ONLY.includes(c.iso)) : countries;
  if (ONLY) {
    const missing = ONLY.filter((iso) => !countries.some((c) => c.iso === iso));
    if (missing.length) log("unknown ISO codes: " + missing.join(", "));
  }
  log("querying " + targets.length + " countries (concurrency " + CONCURRENCY + ")");

  const perCountry = await pool(targets, CONCURRENCY, fetchCountryPeople);

  if (TAIL) {
    log("collecting tail band (" + TAIL_THRESHOLD + "-" + THRESHOLD + ") for " + targets.length + " countries");
    const tails = await pool(targets, CONCURRENCY, fetchCountryTail);
    for (let i = 0; i < targets.length; i++) {
      if (tails[i]?.length) perCountry[i] = [...(perCountry[i] ?? []), ...tails[i]];
    }
  }

  const raw = [];
  const seen = new Set();
  for (let i = 0; i < targets.length; i++) {
    for (const p of perCountry[i] ?? []) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      raw.push({ ...p, sourceCountry: targets[i].name });
    }
  }

  const occMap = await fetchOccupationMap(new Set(raw.flatMap((p) => [...p.occs.keys()])));
  const people = raw.map((p) => {
    const polyName = countryAt(countryIndex, p.lat, p.lon);
    const cats = categorize(p.occs, occMap);
    const primary = cats[0];
    let occ = [...p.occs.values()][0] ?? "";
    for (const [qid, label] of p.occs) {
      if (occMap.get(qid) === primary) { occ = label; break; }
    }
    return {
      id: p.id,
      name: p.name,
      desc: p.desc.length > 140 ? p.desc.slice(0, 137) + "..." : p.desc,
      lat: p.lat,
      lon: p.lon,
      country: polyName ?? p.sourceCountry,
      year: p.year,
      score: p.score,
      cats,
      occ,
      img: p.img,
      wiki: p.wiki,
    };
  });

  // keep the most notable people per country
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

  const payload = {
    v: 1,
    generated: new Date().toISOString(),
    source: "Wikidata Query Service - humans with coordinates and sitelinks",
    count: capped.length,
    people: capped,
  };
  await writeFile(path.join(OUT_DIR, "people.json"), JSON.stringify(payload));

  const countriesWithPeople = new Set(capped.map((p) => p.country)).size;
  const years = capped.map((p) => p.year);
  log(
    "done: " +
      capped.length +
      " people, " +
      countriesWithPeople +
      " countries, " +
      Math.min(...years) +
      ".." +
      Math.max(...years) +
      ", " +
      ((Date.now() - started) / 1000).toFixed(0) +
      "s",
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});