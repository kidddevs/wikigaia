import type { CategoryId, Person } from "../types";

export interface CategoryDef {
  id: CategoryId;
  label: string;
  short: string;
  color: string;
}

export const CATEGORIES: CategoryDef[] = [
  { id: "leadership", label: "Leadership & Power", short: "Leadership", color: "#e5686f" },
  { id: "science", label: "Discovery & Science", short: "Science", color: "#5ad1e6" },
  { id: "sports", label: "Sports & Games", short: "Sports", color: "#8fe388" },
  { id: "culture", label: "Culture & Arts", short: "Culture", color: "#f2a65a" },
  { id: "business", label: "Enterprise & Industry", short: "Enterprise", color: "#b79ced" },
  { id: "thought", label: "Philosophy & Faith", short: "Thought", color: "#e8a1c8" },
  { id: "exploration", label: "Exploration & Frontier", short: "Exploration", color: "#f4d35e" },
  { id: "other", label: "Other Lives", short: "Other", color: "#8d99ae" },
];

export const CATEGORY_BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c])) as Record<
  CategoryId,
  CategoryDef
>;

export const primaryCategory = (p: Person): CategoryId => p.cats[0] ?? "other";

export const categoryColor = (id: CategoryId): string => CATEGORY_BY_ID[id]?.color ?? "#8d99ae";

export const categoryLabel = (id: CategoryId): string => CATEGORY_BY_ID[id]?.label ?? "Other";
