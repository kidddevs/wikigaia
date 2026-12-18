import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export const ROOT = process.cwd();
export const ENDPOINT = "https://query.wikidata.org/sparql";
export const UA = "WikiGaia/0.1 (project@dakidarts.com)";
export const OUT_DIR = path.join(ROOT, "public/data");
export const CACHE_DIR = path.join(ROOT, "scripts/cache");

export const qidOf = (uri) => uri.slice(uri.lastIndexOf("/") + 1);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const chunk = (arr, n) =>
  Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

export function yearOf(iso) {
  const m = iso.match(/^(-?)(\d{1,4})-/);
  if (!m) return null;
  const y = parseInt(m[2], 10);
  return m[1] ? -y : y;
}

export function commonsFile(url) {
  try {
    return decodeURIComponent(url.split("/").pop());
  } catch {
    return null;
  }
}

export function log(...args) {
  console.log(new Date().toISOString().slice(11, 19), ...args);
}

export function parseArgs(argv = process.argv.slice(2)) {
  return new Map(
    argv.map((a) => {
      const [k, ...v] = a.replace(/^--/, "").split("=");
      return [k, v.join("=") || "true"];
    }),
  );
}

/** SPARQL over the Wikidata Query Service, with retries for its flaky days. */
export async function sparql(query, { timeout = 90000, retries = 4 } = {}) {
  const url = ENDPOINT + "?query=" + encodeURIComponent(query) + "&format=json";
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { Accept: "application/sparql-results+json", "User-Agent": UA },
        signal: AbortSignal.timeout(timeout),
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const json = await res.json();
      return json.results.bindings;
    } catch (err) {
      lastErr = err;
      log("  sparql retry " + attempt + "/" + retries + " (" + (err.message || err.name) + ")");
      await sleep(Math.min(attempt * 5000, 30000));
    }
  }
  throw lastErr;
}

/** Sovereign states with an ISO 3166-1 alpha-2 code, cached for offline runs. */
export async function fetchCountries() {
  const cacheFile = path.join(CACHE_DIR, "countries.json");
  log("fetching country list");
  try {
    const rows = await sparql(
      'SELECT ?c ?cLabel ?iso2 WHERE { ?c wdt:P31 wd:Q3624078; wdt:P297 ?iso2. SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } } ORDER BY ?iso2',
      { retries: 6 },
    );
    const seen = new Map();
    for (const r of rows) {
      const qid = qidOf(r.c.value);
      if (!seen.has(qid)) seen.set(qid, { qid, iso: r.iso2.value.toUpperCase(), name: r.cLabel.value });
    }
    const list = [...seen.values()];
    await writeFile(cacheFile, JSON.stringify(list));
    return list;
  } catch (err) {
    try {
      const cached = JSON.parse(await readFile(cacheFile, "utf8"));
      log("country list: network failed, using cache (" + cached.length + " countries)");
      return cached;
    } catch {
      throw err;
    }
  }
}

/** Run an async worker over items with bounded concurrency, preserving order. */
export async function pool(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  async function run() {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      results[i] = await worker(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

export function loadCountryIndex(geojson) {
  return geojson.features
    .filter((f) => f.geometry)
    .map((f) => {
      const bbox = [Infinity, Infinity, -Infinity, -Infinity];
      const walk = (coords) => {
        if (typeof coords[0] === "number") {
          bbox[0] = Math.min(bbox[0], coords[0]);
          bbox[1] = Math.min(bbox[1], coords[1]);
          bbox[2] = Math.max(bbox[2], coords[0]);
          bbox[3] = Math.max(bbox[3], coords[1]);
        } else coords.forEach(walk);
      };
      walk(f.geometry.coordinates);
      return { name: f.properties.name, geometry: f.geometry, bbox };
    });
}

function inRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function inPolygon(lon, lat, polygon) {
  if (!inRing(lon, lat, polygon[0])) return false;
  for (let k = 1; k < polygon.length; k++) if (inRing(lon, lat, polygon[k])) return false;
  return true;
}

export function countryAt(index, lat, lon) {
  for (const f of index) {
    const [minX, minY, maxX, maxY] = f.bbox;
    if (lon < minX || lon > maxX || lat < minY || lat > maxY) continue;
    const g = f.geometry;
    if (g.type === "Polygon" && inPolygon(lon, lat, g.coordinates)) return f.name;
    if (g.type === "MultiPolygon" && g.coordinates.some((p) => inPolygon(lon, lat, p))) return f.name;
  }
  return null;
}