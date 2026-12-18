import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "../store";
import { aggregateCountries } from "../lib/aggregate";
import { searchPeople } from "../lib/search";
import { categoryColor, primaryCategory } from "../data/categories";
import { formatYear } from "../lib/format";
import type { Person } from "../types";

type Option =
  | { kind: "country"; key: string; label: string; sub: string; color?: string; run: () => void }
  | { kind: "person"; key: string; label: string; sub: string; color?: string; run: () => void };

export default function Search() {
  const people = useStore((s) => s.people);
  const selectPerson = useStore((s) => s.selectPerson);
  const selectCountry = useStore((s) => s.selectCountry);
  const countryStats = useMemo(() => aggregateCountries(people), [people]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (e.key === "/" && tag !== "INPUT" && tag !== "TEXTAREA") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const personHits = useMemo(() => searchPeople(people, query, 6), [people, query]);

  const options = useMemo<Option[]>(() => {
    const needle = query.trim().toLowerCase();
    const countryHits =
      needle.length < 2
        ? []
        : [...countryStats.values()]
            .filter((c) => c.name.toLowerCase().includes(needle))
            .sort((a, b) => b.count - a.count)
            .slice(0, 3)
            .map<Option>((c) => ({
              kind: "country",
              key: "c:" + c.name,
              label: c.name,
              sub: c.count + " lives",
              run: () => selectCountry(c.name),
            }));
    const personOpts = personHits.map<Option>((p: Person) => ({
      kind: "person",
      key: p.id,
      label: p.name,
      sub: formatYear(p.year) + " · " + p.country,
      color: categoryColor(primaryCategory(p)),
      run: () => selectPerson(p),
    }));
    return [...countryHits, ...personOpts];
  }, [query, countryStats, personHits, selectCountry, selectPerson]);

  useEffect(() => setActiveIndex(0), [query]);

  const choose = (opt: Option) => {
    opt.run();
    setOpen(false);
    setQuery("");
  };

  return (
    <div className="search" ref={boxRef}>
      <input
        ref={inputRef}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActiveIndex((i) => Math.min(i + 1, options.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActiveIndex((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter" && options[activeIndex]) {
            choose(options[activeIndex]);
          } else if (e.key === "Escape") {
            setOpen(false);
            (e.target as HTMLInputElement).blur();
          }
        }}
        placeholder="Search people or countries"
        aria-label="Search people or countries"
        spellCheck={false}
      />
      {open && query.trim().length >= 2 && (
        <div className="search-results" role="listbox">
          {options.length === 0 && <div className="search-empty">Nothing in the atlas matches that.</div>}
          {options.map((opt, i) => (
            <button
              key={opt.key}
              className="search-result"
              data-active={i === activeIndex}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => choose(opt)}
              onMouseEnter={() => setActiveIndex(i)}
              role="option"
              aria-selected={i === activeIndex}
            >
              {opt.color ? (
                <span className="swatch" style={{ background: opt.color }} />
              ) : (
                <span className="swatch swatch-ring" />
              )}
              <span className="search-label">{opt.label}</span>
              <span className="search-sub">{opt.sub}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
