import { useEffect, useMemo } from "react";
import { useStore } from "../store";
import { primaryCategory } from "../data/categories";
import { eraOf, formatYear } from "../lib/format";

const BINS = 80;

export default function Timeline() {
  const people = useStore((s) => s.people);
  const active = useStore((s) => s.active);
  const year = useStore((s) => s.year);
  const playing = useStore((s) => s.playing);
  const setYear = useStore((s) => s.setYear);
  const setPlaying = useStore((s) => s.setPlaying);

  const { minYear, maxYear } = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    for (const p of people) {
      min = Math.min(min, p.year);
      max = Math.max(max, p.year);
    }
    return { minYear: min === Infinity ? -3000 : min, maxYear: max === -Infinity ? 2026 : max };
  }, [people]);

  const bins = useMemo(() => {
    const counts = new Array(BINS).fill(0);
    const span = Math.max(maxYear - minYear, 1);
    for (const p of people) {
      if (!active[primaryCategory(p)]) continue;
      const idx = Math.min(BINS - 1, Math.max(0, Math.floor(((p.year - minYear) / span) * BINS)));
      counts[idx]++;
    }
    return counts;
  }, [people, active, minYear, maxYear]);

  const maxBin = Math.max(...bins, 1);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      const span = Math.max(maxYear - minYear, 1);
      const next = useStore.getState().year + (dt / 1000) * (span / 45);
      if (next >= maxYear) {
        setYear(maxYear);
        setPlaying(false);
        return;
      }
      // keep the fractional year: rounding here would discard each frame's progress
      setYear(next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, minYear, maxYear, setYear, setPlaying]);

  const togglePlay = () => {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (year >= maxYear) setYear(minYear);
    setPlaying(true);
  };

  return (
    <div className="timeline">
      <div className="timeline-head">
        <button className="timeline-play" onClick={togglePlay} aria-label={playing ? "Pause" : "Play history"}>
          {playing ? "❚❚" : "▶"}
        </button>
        <div className="timeline-year">
          {formatYear(year)}
          <span className="timeline-era">{eraOf(year)}</span>
        </div>
      </div>
      <div className="timeline-plot">
        <div className="timeline-hist" aria-hidden="true">
          {bins.map((count, i) => (
            <span
              key={i}
              className="hist-bar"
              data-on={minYear + ((i + 0.5) / BINS) * (maxYear - minYear) <= year}
              style={{ height: Math.max(2, Math.sqrt(count / maxBin) * 100) + "%" }}
            />
          ))}
        </div>
        <input
          type="range"
          min={minYear}
          max={maxYear}
          step={1}
          value={year}
          onChange={(e) => {
            setPlaying(false);
            setYear(Number(e.target.value));
          }}
          aria-label="People born up to this year"
        />
      </div>
      <div className="timeline-range">
        <span>{formatYear(minYear)}</span>
        <span>{formatYear(maxYear)}</span>
      </div>
    </div>
  );
}
