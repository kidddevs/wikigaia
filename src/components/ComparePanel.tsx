import { useMemo, useState } from "react";
import { useStore } from "../store";
import { aggregateCountries } from "../lib/aggregate";
import { CATEGORY_BY_ID, LAYER_BY_ID } from "../data/categories";
import { formatYear } from "../lib/format";
import type { CategoryId } from "../types";

export default function ComparePanel({ country }: { country: string }) {
  const people = useStore((s) => s.people);
  const closeModal = useStore((s) => s.closeModal);
  const stats = useMemo(() => aggregateCountries(people), [people]);
  const layer = LAYER_BY_ID[useStore((s) => s.layerId)];
  const a = stats.get(country);
  const [b, setB] = useState<string>(() => {
    const base = stats.get(country)?.count ?? 0;
    const candidates = [...stats.values()].filter((c) => c.name !== country && c.count > 0);
    candidates.sort((x, y) => Math.abs(x.count - base) - Math.abs(y.count - base));
    return candidates[0]?.name ?? "";
  });
  const bb = stats.get(b);
  const options = useMemo(() => [...stats.values()].sort((x, y) => y.count - x.count), [stats]);

  const catRows = useMemo(() => {
    if (!a || !bb) return [];
    const ids = new Set<CategoryId>([
      ...(Object.keys(a.byCat) as CategoryId[]),
      ...(Object.keys(bb.byCat) as CategoryId[]),
    ]);
    return [...ids]
      .map((cat) => ({ cat, a: a.byCat[cat] ?? 0, b: bb.byCat[cat] ?? 0 }))
      .sort((x, y) => y.a + y.b - (x.a + x.b))
      .slice(0, 7);
  }, [a, bb]);

  if (!a) return null;

  const metric = (label: string, va: string | number, vb: string | number) => (
    <div className="compare-metric" key={label}>
      <span className="compare-val">{va}</span>
      <span className="compare-lbl">{label}</span>
      <span className="compare-val compare-val-b">{vb}</span>
    </div>
  );

  return (
    <div
      className="modal-backdrop"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) closeModal();
      }}
    >
      <div className="modal compare-modal" role="dialog" aria-modal="true" aria-label="Compare countries">
        <div className="modal-head">
          <span className="panel-eyebrow">Country comparison</span>
          <button className="panel-close" onClick={closeModal} aria-label="Close">
            ×
          </button>
        </div>

        <div className="compare-head">
          <div>
            <div className="panel-eyebrow">First country</div>
            <h2 className="compare-name">{a.name}</h2>
            <div className="panel-meta">
              {a.count} {layer.entryNoun} · {formatYear(a.minYear)} – {formatYear(a.maxYear)}
            </div>
          </div>
          <div className="compare-vs">versus</div>
          <div>
            <div className="panel-eyebrow">Challenger</div>
            <select
              className="compare-select"
              value={b}
              onChange={(e) => setB(e.target.value)}
              aria-label="Second country"
            >
              {options.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name} ({c.count})
                </option>
              ))}
            </select>
            {bb && (
              <div className="panel-meta">
                {bb.count} {layer.entryNoun} · {formatYear(bb.minYear)} – {formatYear(bb.maxYear)}
              </div>
            )}
          </div>
        </div>

        {bb && (
          <>
            <div className="compare-metrics">
              {metric(layer.entryNoun, a.count, bb.count)}
              {metric("earliest birth", formatYear(a.minYear), formatYear(bb.minYear))}
              {metric("latest birth", formatYear(a.maxYear), formatYear(bb.maxYear))}
            </div>

            <section className="panel-section">
              <div className="panel-section-title">
                <span>Callings</span>
                <span>people</span>
              </div>
              {catRows.map((r) => (
                <div className="compare-metric compare-cat-row" key={r.cat}>
                  <span className="compare-val">{r.a || "–"}</span>
                  <span className="compare-cat" style={{ color: CATEGORY_BY_ID[r.cat].color }}>
                    {CATEGORY_BY_ID[r.cat].short}
                  </span>
                  <span className="compare-val compare-val-b">{r.b || "–"}</span>
                </div>
              ))}
            </section>

            <section className="panel-section">
              <div className="panel-section-title">
                <span>Most notable</span>
                <span>top 3</span>
              </div>
              <div className="compare-people">
                <ol>
                  {a.people.slice(0, 3).map((p) => (
                    <li key={p.id}>
                      <span>{formatYear(p.year)}</span>
                      {p.name}
                    </li>
                  ))}
                </ol>
                <ol>
                  {bb.people.slice(0, 3).map((p) => (
                    <li key={p.id}>
                      <span>{formatYear(p.year)}</span>
                      {p.name}
                    </li>
                  ))}
                </ol>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}