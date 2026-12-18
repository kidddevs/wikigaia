#!/usr/bin/env node
/**
 * WikiGaia data pipeline - Human connection / migration enrichment.
 *
 * For every person already in people.json, looks up their place of death
 * (chunked VALUES queries - tiny compared to the country joins) and writes
 * public/data/migration.json as { id: { lat, lon, country } }.
 *
 * Usage:
 *   node scripts/build-migration.mjs            # resumes from cache
 *   node scripts/build-migration.mjs --refresh  # ignore the local cache
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { CACHE_DIR, OUT_DIR, chunk, log, parseArgs, pool, qidOf, sparql } from "./lib/core.mjs";

const opt = parseArgs();
const REFRESH = opt.has("refresh");
const CONCURRENCY = Number(opt.get("concurrency") ?? 3);
const CACHE_FILE = path.join(CACHE_DIR, "migration.json");

async function main() {
  const people = JSON.parse(await readFile(path.join(OUT_DIR, "people.json"), "utf8")).people;
  let cache = {};
  if (!REFRESH) {
    try {
      cache = JSON.parse(await readFile(CACHE_FILE, "utf8"));
    } catch {}
  }
  const ids = people.map((p) => p.id).filter((id) => !cache[id]);
  log("people: " + people.length + ", already resolved: " + Object.keys(cache).length + ", todo: " + ids.length);

  const batches = chunk(ids, 150);
  let done = 0;
  await pool(batches, CONCURRENCY, async (batch) => {
    try {
      const rows = await sparql(
        "SELECT ?p ?deathCoord ?deathCountryLabel WHERE { VALUES ?p { " +
          batch.map((id) => "wd:" + id).join(" ") +
          ' } ?p wdt:P20 ?deathPlace. ?deathPlace wdt:P625 ?deathCoord. OPTIONAL { ?deathPlace wdt:P17 ?deathCountry. } SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }',
        { retries: 2, timeout: 90000 },
      );
      for (const row of rows) {
        const m = row.deathCoord.value.match(/Point\(([-\d.]+) ([-\d.]+)\)/);
        if (!m) continue;
        cache[qidOf(row.p.value)] = {
          lat: Number(m[2]),
          lon: Number(m[1]),
          country: row.deathCountryLabel?.value ?? "",
        };
      }
      // remember misses too, so reruns don't ask again
      for (const id of batch) if (!cache[id]) cache[id] = null;
      done++;
      if (done % 10 === 0) log("  batches " + done + "/" + batches.length);
    } catch (err) {
      log("  migration batch failed (" + (err.message || err.name) + ")");
    }
  });

  await writeFile(CACHE_FILE, JSON.stringify(cache));
  const resolved = Object.fromEntries(Object.entries(cache).filter(([, v]) => v));
  await writeFile(path.join(OUT_DIR, "migration.json"), JSON.stringify(resolved));
  log("done: " + Object.keys(resolved).length + " people with a place of death");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});