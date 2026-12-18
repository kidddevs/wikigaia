import type { CategoryId, Person } from "../types";
import { primaryCategory } from "../data/categories";

export interface CountryStats {
  name: string;
  count: number;
  people: Person[];
  byCat: Partial<Record<CategoryId, number>>;
  lat: number;
  lon: number;
  minYear: number;
  maxYear: number;
}

/**
 * Groups people by country. The country centroid uses a circular mean for
 * longitude so countries across the antimeridian still land in the right place.
 */
export function aggregateCountries(people: Person[]): Map<string, CountryStats> {
  const map = new Map<string, CountryStats>();
  for (const p of people) {
    let c = map.get(p.country);
    if (!c) {
      c = {
        name: p.country,
        count: 0,
        people: [],
        byCat: {},
        lat: 0,
        lon: 0,
        minYear: p.year,
        maxYear: p.year,
      };
      map.set(p.country, c);
    }
    c.count++;
    c.people.push(p);
    const cat = primaryCategory(p);
    c.byCat[cat] = (c.byCat[cat] ?? 0) + 1;
    c.lat += p.lat;
    c.lon += p.lon;
    c.minYear = Math.min(c.minYear, p.year);
    c.maxYear = Math.max(c.maxYear, p.year);
  }
  for (const c of map.values()) {
    c.lat /= c.count;
    const rad = (c.lon / c.count) * (Math.PI / 180);
    // circular mean: recompute from raw longitudes for correctness
    let x = 0;
    let y = 0;
    for (const p of c.people) {
      const r = p.lon * (Math.PI / 180);
      x += Math.cos(r);
      y += Math.sin(r);
    }
    c.lon = (Math.atan2(y, x) * 180) / Math.PI;
    void rad;
    c.people.sort((a, b) => b.score - a.score);
  }
  return map;
}
