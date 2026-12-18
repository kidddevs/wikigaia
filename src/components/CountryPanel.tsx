import { useMemo } from "react";
import { useStore } from "../store";
import { CATEGORY_BY_ID, LAYER_BY_ID, categoryColor, primaryCategory } from "../data/categories";
import { aggregateCountries } from "../lib/aggregate";
import { formatYear } from "../lib/format";
import type { CategoryId } from "../types";

export default function CountryPanel() {
  const country = useStore((s) => s.selectedCountry);
  const close = useStore((s) => s.closePanels);
  const selectPerson = useStore((s) => s.selectPerson);
  const people = useStore((s) => s.people);
  const openIdentity = useStore((s) => s.openIdentity);
  const openCompare = useStore((s) => s.openCompare);
  const layer = LAYER_BY_ID[useStore((s) => s.layerId)];
  const stats = useMemo(() => aggregateCountries(people), [people]);
  const info = country ? stats.get(country) : undefined;

  if (!country) return null;

  const catEntries = info
    ? (Object.entries(info.byCat) as [CategoryId, number][]).sort((a, b) => b[1] - a[1])
    : [];
  const maxCat = Math.max(...catEntries.map(([, n]) => n), 1);

  return (
    <aside className="panel" aria-label="Country dossier">
      <div className="panel-head">
        <span className="panel-eyebrow">Country dossier</span>
        <button className="panel-close" onClick={close} aria-label="Close">
          ×
        </button>
      </div>
      <h2 className="panel-title">{country}</h2>
      {info ? (
        <div className="panel-meta">
          {info.count} {layer.entryNoun} · {formatYear(info.minYear)} – {formatYear(info.maxYear)}
        </div>
      ) : (
        <div className="panel-meta">Nothing recorded in the atlas yet</div>
      )}

      {info && (
        <>
          <section className="panel-section">
            <div className="panel-section-title">
              <span>Callings</span>
              <span>{catEntries.length}</span>
            </div>
            {catEntries.map(([cat, count]) => (
              <div className="cat-row" key={cat}>
                <span className="cat-name">{CATEGORY_BY_ID[cat].short}</span>
                <span className="cat-track">
                  <span
                    className="cat-fill"
                    style={{ width: (count / maxCat) * 100 + "%", background: categoryColor(cat) }}
                  />
                </span>
                <span className="cat-num">{count}</span>
              </div>
            ))}
          </section>

          <section className="panel-section">
            <div className="panel-section-title">
              <span>Most notable</span>
              <span>Top {Math.min(info.people.length, 10)}</span>
            </div>
            {info.people.slice(0, 10).map((p) => (
              <button className="mini-person" key={p.id} onClick={() => selectPerson(p)}>
                <span className="mini-year">{formatYear(p.year)}</span>
                <span className="mini-name">{p.name}</span>
                <span
                  className="mini-cat"
                  style={{ background: CATEGORY_BY_ID[primaryCategory(p)].color }}
                />
              </button>
            ))}
          </section>
        </>
      )}

      {info && !layer.live && (
        <div className="panel-actions">
          <button onClick={() => openIdentity(country)}>Identity card</button>
          <button onClick={() => openCompare(country)}>Compare</button>
        </div>
      )}

      {!info && (
        <p className="person-desc" style={{ marginTop: 14 }}>
          This country has no people in the current dataset. It may be missing from the
          snapshot, or nobody matched the notability threshold.
        </p>
      )}
    </aside>
  );
}
