import { useEffect, useState } from "react";
import { useStore } from "../store";
import { CATEGORY_BY_ID, categoryColor, primaryCategory } from "../data/categories";
import { formatYear } from "../lib/format";

export default function PersonCard() {
  const person = useStore((s) => s.selectedPerson);
  const close = useStore((s) => s.closePanels);
  const migration = useStore((s) => s.migration);
  const [imgFailed, setImgFailed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);

  useEffect(() => {
    setImgFailed(false);
    setImgLoaded(false);
  }, [person?.id]);

  if (!person) return null;
  const cat = primaryCategory(person);
  const imgUrl = person.img
    ? "https://commons.wikimedia.org/wiki/Special:FilePath/" + encodeURIComponent(person.img) + "?width=560"
    : null;

  return (
    <aside className="panel" aria-label="Person details">
      <div className="panel-head">
        <span className="panel-eyebrow" style={{ color: categoryColor(cat) }}>
          {CATEGORY_BY_ID[cat].label}
        </span>
        <button className="panel-close" onClick={close} aria-label="Close">
          ×
        </button>
      </div>

      <div className="person-media">
        <div className="person-monogram" aria-hidden="true">
          {person.name.charAt(0)}
        </div>
        {imgUrl && !imgFailed && (
          <img
            className="person-photo"
            src={imgUrl}
            alt={person.name}
            data-loaded={imgLoaded}
            onLoad={() => setImgLoaded(true)}
            onError={() => setImgFailed(true)}
          />
        )}
      </div>

      <h2 className="person-name">{person.name}</h2>
      {person.desc && <p className="person-desc">{person.desc}</p>}

      <div className="chips">
        {person.cats.map((c) => (
          <span key={c} className="chip" style={{ borderColor: categoryColor(c) + "55" }}>
            <span className="swatch" style={{ background: categoryColor(c) }} />
            {CATEGORY_BY_ID[c].short}
          </span>
        ))}
      </div>

      <dl className="meta">
        <div>
          <dt>{person.kind === "org" ? "Founded" : person.kind === "event" ? "When" : "Born"}</dt>
          <dd>
            {formatYear(person.year)} · {person.country}
          </dd>
        </div>
        <div>
          <dt>Calling</dt>
          <dd>{person.occ || "Unrecorded"}</dd>
        </div>
        {person.genres && person.genres.length > 0 && (
          <div>
            <dt>Genres</dt>
            <dd>{person.genres.join(", ")}</dd>
          </div>
        )}
        {person.kind === "event" ? (
          <div>
            <dt>Magnitude</dt>
            <dd>{(person.score / 20).toFixed(1)}</dd>
          </div>
        ) : (
          <div>
            <dt>Reach</dt>
            <dd>{person.score} Wikipedia language editions</dd>
          </div>
        )}
        {person && migration[person.id] && (
          <div>
            <dt>Died in</dt>
            <dd>{migration[person.id].country || "Elsewhere"}</dd>
          </div>
        )}
        <div>
          <dt>Place</dt>
          <dd>
            {Math.abs(person.lat).toFixed(2)}° {person.lat >= 0 ? "N" : "S"},{" "}
            {Math.abs(person.lon).toFixed(2)}° {person.lon >= 0 ? "E" : "W"}
          </dd>
        </div>
      </dl>

      <div className="panel-links">
        {person.wiki && (
          <a href={person.wiki} target="_blank" rel="noreferrer">
            {person.kind === "event" ? "USGS report" : "Wikipedia"} ↗
          </a>
        )}
        <a href={"https://www.wikidata.org/wiki/" + person.id} target="_blank" rel="noreferrer">
          Wikidata ↗
        </a>
      </div>
    </aside>
  );
}
