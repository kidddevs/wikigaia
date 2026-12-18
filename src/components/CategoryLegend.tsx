import { useMemo } from "react";
import { useStore } from "../store";
import { LAYER_BY_ID, primaryCategory } from "../data/categories";

export default function CategoryLegend() {
  const people = useStore((s) => s.people);
  const layerId = useStore((s) => s.layerId);
  const active = useStore((s) => s.active);
  const toggleCategory = useStore((s) => s.toggleCategory);
  const layer = LAYER_BY_ID[layerId];

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const p of people) {
      const cat = primaryCategory(p);
      c[cat] = (c[cat] ?? 0) + 1;
    }
    return c;
  }, [people]);

  return (
    <div className="legend" role="group" aria-label={"Filter by " + layer.legendTitle.toLowerCase()}>
      <div className="legend-title">{layer.legendTitle}</div>
      {layer.categories.map((cat) => (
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
