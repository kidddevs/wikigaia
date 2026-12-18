import { type LayerDef } from "../data/categories";
import type { Person } from "../types";
import { countryAt, loadCountryIndex, type IndexedCountry } from "./geo";

const BASE = import.meta.env.BASE_URL;
const LIVE_URL = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson";

let countryIndex: IndexedCountry[] | null = null;
let countryPromise: Promise<IndexedCountry[]> | null = null;

async function countries(): Promise<IndexedCountry[]> {
  if (countryIndex) return countryIndex;
  if (!countryPromise) {
    countryPromise = fetch(BASE + "data/countries.geojson")
      .then((r) => r.json())
      .then((d) => {
        countryIndex = loadCountryIndex(d);
        return countryIndex;
      });
  }
  return countryPromise;
}

interface QuakeFeature {
  id: string;
  geometry?: { coordinates?: number[] };
  properties?: { mag?: number; place?: string; time?: number; url?: string };
}

/** Live world: today's earthquakes from USGS, placed inside country polygons. */
async function loadLive(): Promise<Person[]> {
  const [res, index] = await Promise.all([fetch(LIVE_URL), countries()]);
  if (!res.ok) throw new Error("HTTP " + res.status);
  const json = (await res.json()) as { features?: QuakeFeature[] };
  const now = new Date().getFullYear();
  return (json.features ?? [])
    .map((f): Person | null => {
      const lon = f.geometry?.coordinates?.[0];
      const lat = f.geometry?.coordinates?.[1];
      if (typeof lat !== "number" || typeof lon !== "number") return null;
      const mag = f.properties?.mag ?? 0;
      const cat = mag >= 6.5 ? "strong" : mag >= 5.5 ? "moderate" : mag >= 4.5 ? "light" : "minor";
      return {
        id: f.id,
        kind: "event",
        name: "M" + mag.toFixed(1),
        desc: f.properties?.place ?? "Earthquake",
        lat,
        lon,
        country: countryAt(index, lat, lon) ?? "Open sea",
        year: f.properties?.time ? new Date(f.properties.time).getFullYear() : now,
        score: Math.round(Math.max(mag, 0) * 20),
        cats: [cat],
        occ: "earthquake",
        img: null,
        wiki: f.properties?.url ?? null,
      };
    })
    .filter((p): p is Person => p !== null);
}

export async function loadLayerData(layer: LayerDef): Promise<Person[]> {
  if (layer.id === "live") return loadLive();
  const res = await fetch(BASE + layer.dataFile);
  if (!res.ok) throw new Error("HTTP " + res.status);
  const json = (await res.json()) as { people: Person[] };
  return json.people;
}
