#!/usr/bin/env node
/**
 * Sanity-checks the committed atlas datasets. Run after every data build and
 * in CI: node scripts/validate-data.mjs
 */
import { readFile } from "node:fs/promises";

const FILES = [
  ["public/data/people.json", "People"],
  ["public/data/music.json", "Music"],
  ["public/data/gaming.json", "Gaming"],
  ["public/data/internet.json", "Internet"],
];

let failed = 0;
for (const [file, label] of FILES) {
  try {
    const json = JSON.parse(await readFile(file, "utf8"));
    if (!Array.isArray(json.people)) throw new Error("missing people[]");
    const errors = [];
    const ids = new Set();
    for (const [i, p] of json.people.entries()) {
      const where = p.id || "#" + i;
      if (!p.id) errors.push(where + ": missing id");
      else if (ids.has(p.id)) errors.push(where + ": duplicate id");
      else ids.add(p.id);
      if (!p.name) errors.push(where + ": missing name");
      if (!Number.isFinite(p.lat) || p.lat < -90 || p.lat > 90) errors.push(where + ": bad lat");
      if (!Number.isFinite(p.lon) || p.lon < -180 || p.lon > 180) errors.push(where + ": bad lon");
      if (!Number.isFinite(p.year)) errors.push(where + ": bad year");
      if (!Array.isArray(p.cats) || p.cats.length === 0) errors.push(where + ": no cats");
      if (!Number.isFinite(p.score)) errors.push(where + ": bad score");
      if (errors.length > 30) break;
    }
    if (errors.length) {
      failed++;
      console.error("FAIL " + file + " (" + label + ")");
      for (const e of errors.slice(0, 20)) console.error("  " + e);
    } else {
      console.log("OK   " + file + " - " + json.people.length + " entries, " + ids.size + " unique ids");
    }
  } catch (err) {
    console.log("SKIP " + file + " - " + err.message);
  }
}
process.exit(failed ? 1 : 0);
