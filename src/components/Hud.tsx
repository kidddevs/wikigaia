import { useMemo } from "react";
import { useStore } from "../store";
import { LAYER_BY_ID } from "../data/categories";
import { formatNumber } from "../lib/format";

export default function Hud() {
  const people = useStore((s) => s.people);
  const layer = LAYER_BY_ID[useStore((s) => s.layerId)];
  const stats = useMemo(() => {
    const countries = new Set(people.map((p) => p.country)).size;
    let min = Infinity;
    let max = -Infinity;
    for (const p of people) {
      min = Math.min(min, p.year);
      max = Math.max(max, p.year);
    }
    return { total: people.length, countries, span: max - min };
  }, [people]);
  return (
    <div className="hud">
      <div>
        <strong>{formatNumber(stats.total)}</strong> {layer.entryNoun} ·{" "}
        <strong>{stats.countries}</strong> {stats.countries === 1 ? "country" : "countries"}
      </div>
      <div>{layer.live ? "live feed · USGS" : formatNumber(stats.span) + " years of history"}</div>
      <div className="hud-src">Wikidata · Wikipedia</div>
    </div>
  );
}
