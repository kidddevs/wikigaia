import type { CountryFeature } from "../types";

type Ring = Array<[number, number]>;

export interface IndexedCountry {
  name: string;
  geometry: { type: string; coordinates: unknown };
  bbox: [number, number, number, number];
}

/** Pre-indexes country polygons with bounding boxes for fast point lookup. */
export function loadCountryIndex(geojson: { features: CountryFeature[] }): IndexedCountry[] {
  return geojson.features
    .filter((f) => f.geometry)
    .map((f) => {
      const bbox: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
      const walk = (coords: unknown): void => {
        const c = coords as number[] | unknown[];
        if (typeof c[0] === "number") {
          const [x, y] = c as number[];
          bbox[0] = Math.min(bbox[0], x);
          bbox[1] = Math.min(bbox[1], y);
          bbox[2] = Math.max(bbox[2], x);
          bbox[3] = Math.max(bbox[3], y);
        } else {
          (c as unknown[]).forEach(walk);
        }
      };
      walk(f.geometry.coordinates);
      return { name: f.properties.name, geometry: f.geometry, bbox };
    });
}

function inRing(lon: number, lat: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function inPolygon(lon: number, lat: number, polygon: Ring[]): boolean {
  if (!inRing(lon, lat, polygon[0])) return false;
  for (let k = 1; k < polygon.length; k++) if (inRing(lon, lat, polygon[k])) return false;
  return true;
}

export function countryAt(index: IndexedCountry[], lat: number, lon: number): string | null {
  for (const f of index) {
    const [minX, minY, maxX, maxY] = f.bbox;
    if (lon < minX || lon > maxX || lat < minY || lat > maxY) continue;
    const g = f.geometry as { type: string; coordinates: Ring[] | Ring[][] };
    if (g.type === "Polygon" && inPolygon(lon, lat, g.coordinates as Ring[])) return f.name;
    if (
      g.type === "MultiPolygon" &&
      (g.coordinates as Ring[][]).some((p) => inPolygon(lon, lat, p))
    )
      return f.name;
  }
  return null;
}
