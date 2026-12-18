export type CategoryId =
  | "leadership"
  | "science"
  | "sports"
  | "culture"
  | "business"
  | "thought"
  | "exploration"
  | "other";

export interface Person {
  id: string;
  name: string;
  desc: string;
  lat: number;
  lon: number;
  country: string;
  year: number;
  score: number;
  cats: CategoryId[];
  occ: string;
  img: string | null;
  wiki: string | null;
}

export interface PeopleData {
  v: number;
  generated: string;
  source: string;
  count: number;
  people: Person[];
}

export interface CountryFeature {
  type: "Feature";
  properties: { name: string };
  geometry: { type: string; coordinates: unknown };
}
