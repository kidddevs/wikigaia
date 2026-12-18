import type { Person } from "../types";

function subsequence(haystack: string, needle: string): number {
  let h = 0;
  let n = 0;
  let start = -1;
  while (h < haystack.length && n < needle.length) {
    if (haystack[h] === needle[n]) {
      if (start < 0) start = h;
      n++;
    }
    h++;
  }
  return n === needle.length ? start : -1;
}

export function searchPeople(people: Person[], query: string, limit = 6): Person[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const scored: Array<{ p: Person; s: number }> = [];
  for (const p of people) {
    const name = p.name.toLowerCase();
    let s = -1;
    if (name.startsWith(q)) s = 30;
    else if (name.includes(q)) s = 20;
    else {
      const idx = subsequence(name, q);
      if (idx >= 0) s = 10 - Math.min(idx, 8);
    }
    if (s >= 0) scored.push({ p, s: s + Math.min(p.score, 400) / 400 });
  }
  scored.sort((a, b) => b.s - a.s);
  return scored.slice(0, limit).map((x) => x.p);
}
