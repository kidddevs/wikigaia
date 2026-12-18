import { useMemo } from "react";
import { useStore } from "../store";
import { CATEGORIES, primaryCategory } from "../data/categories";
import type { CategoryId } from "../types";

export default function CategoryLegend() {
  const people = useStore((s) => s.people);
  const active = useStore((s) => s.active);
  const toggleCategory = useStore((s) => s.toggleCategory);

  const counts = useMemo(() => {
    const c: Partial<Record<CategoryId, number>> = {};
    for (const p of people) {
      const cat = primaryCategory(p);
      c[cat] = (c[cat] ?? 0) + 1;
    }
    return c;
  }, [people]);

  return (
    <div className="legend" role="group" aria-label="Filter by calling">
      <div className="legend-title">Callings</div>
      {CATEGORIES.map((cat) => (
        <button
          key={cat.id}
          className="legend-item"
          data-off={!active[cat.id]}
          aria-pressed={active[cat.id]}
          onClick={() => toggleCategory(cat.id)}
        >
          <span className="swatch" style={{ background: cat.color }} />
          <span className="legend-label">{cat.label}</span>
          <span className="legend-count">{counts[cat.id] ?? 0}</span>
        </button>
      ))}
    </div>
  );
}
