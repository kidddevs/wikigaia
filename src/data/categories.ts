import type { Person } from "../types";

export interface CategoryDef {
  id: string;
  label: string;
  short: string;
  color: string;
}

export const PEOPLE_CATEGORIES: CategoryDef[] = [
  { id: "leadership", label: "Leadership & Power", short: "Leadership", color: "#e5686f" },
  { id: "science", label: "Discovery & Science", short: "Science", color: "#5ad1e6" },
  { id: "sports", label: "Sports & Games", short: "Sports", color: "#8fe388" },
  { id: "culture", label: "Culture & Arts", short: "Culture", color: "#f2a65a" },
  { id: "business", label: "Enterprise & Industry", short: "Enterprise", color: "#b79ced" },
  { id: "thought", label: "Philosophy & Faith", short: "Thought", color: "#e8a1c8" },
  { id: "exploration", label: "Exploration & Frontier", short: "Exploration", color: "#f4d35e" },
  { id: "other", label: "Other Lives", short: "Other", color: "#8d99ae" },
];

export const GAMING_CATEGORIES: CategoryDef[] = [
  { id: "studios", label: "Game Studios", short: "Studios", color: "#b79ced" },
  { id: "esports", label: "Esports", short: "Esports", color: "#e5686f" },
  { id: "creators", label: "Streamers & Creators", short: "Creators", color: "#f2a65a" },
  { id: "makers", label: "Game Makers", short: "Makers", color: "#5ad1e6" },
  { id: "other", label: "Other", short: "Other", color: "#8d99ae" },
];

export const LIVE_CATEGORIES: CategoryDef[] = [
  { id: "minor", label: "Minor quake", short: "Minor", color: "#5ad1e6" },
  { id: "light", label: "Light quake", short: "Light", color: "#f4d35e" },
  { id: "moderate", label: "Moderate quake", short: "Moderate", color: "#f2a65a" },
  { id: "strong", label: "Strong quake", short: "Strong", color: "#e5686f" },
];

export const INTERNET_CATEGORIES: CategoryDef[] = [
  { id: "creators", label: "Creators", short: "Creators", color: "#f2a65a" },
  { id: "bloggers", label: "Bloggers", short: "Bloggers", color: "#8fe388" },
  { id: "podcasters", label: "Podcasters", short: "Podcasters", color: "#e8a1c8" },
  { id: "platforms", label: "Platforms", short: "Platforms", color: "#7fb3d5" },
  { id: "other", label: "Other", short: "Other", color: "#8d99ae" },
];

export const MUSIC_CATEGORIES: CategoryDef[] = [
  { id: "classical", label: "Classical & Opera", short: "Classical", color: "#d9c8a9" },
  { id: "jazz", label: "Jazz & Blues", short: "Jazz", color: "#7fb3d5" },
  { id: "rock", label: "Rock & Metal", short: "Rock", color: "#e5686f" },
  { id: "pop", label: "Pop & Electronic", short: "Pop", color: "#e8a1c8" },
  { id: "hiphop", label: "Hip-Hop & R&B", short: "Hip-Hop", color: "#f2a65a" },
  { id: "folk", label: "Folk & Country", short: "Folk", color: "#8fe388" },
  { id: "global", label: "Global & Roots", short: "Global", color: "#f4d35e" },
  { id: "other", label: "Other Voices", short: "Other", color: "#8d99ae" },
];

// Every category across every layer, deduped by id (e.g. "other").
const registry = new Map<string, CategoryDef>();
for (const c of [...PEOPLE_CATEGORIES, ...MUSIC_CATEGORIES, ...GAMING_CATEGORIES, ...INTERNET_CATEGORIES, ...LIVE_CATEGORIES]) {
  if (!registry.has(c.id)) registry.set(c.id, c);
}
export const CATEGORIES: CategoryDef[] = [...registry.values()];

export const CATEGORY_BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c])) as Record<
  string,
  CategoryDef
>;

export type LayerId = "people" | "music" | "gaming" | "internet" | "live";

export interface LayerDef {
  id: LayerId;
  label: string;
  dataFile: string;
  categories: CategoryDef[];
  entryNoun: string;
  legendTitle: string;
  live?: boolean;
}

export const LAYERS: LayerDef[] = [
  {
    id: "people",
    label: "People",
    dataFile: "data/people.json",
    categories: PEOPLE_CATEGORIES,
    entryNoun: "lives",
    legendTitle: "Callings",
  },
  {
    id: "music",
    label: "Music",
    dataFile: "data/music.json",
    categories: MUSIC_CATEGORIES,
    entryNoun: "artists",
    legendTitle: "Genres",
  },
  {
    id: "gaming",
    label: "Gaming",
    dataFile: "data/gaming.json",
    categories: GAMING_CATEGORIES,
    entryNoun: "figures",
    legendTitle: "Scenes",
  },
  {
    id: "internet",
    label: "Internet",
    dataFile: "data/internet.json",
    categories: INTERNET_CATEGORIES,
    entryNoun: "voices",
    legendTitle: "Corners",
  },
  {
    id: "live",
    label: "Live",
    dataFile: "",
    categories: LIVE_CATEGORIES,
    entryNoun: "events",
    legendTitle: "Magnitudes",
    live: true,
  },
];

export const LAYER_BY_ID = Object.fromEntries(LAYERS.map((l) => [l.id, l])) as Record<LayerId, LayerDef>;

export const primaryCategory = (p: Person): string => p.cats[0] ?? "other";

export const categoryColor = (id: string): string => CATEGORY_BY_ID[id]?.color ?? "#8d99ae";

export const categoryLabel = (id: string): string => CATEGORY_BY_ID[id]?.label ?? "Other";
