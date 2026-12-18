import { useCallback, useEffect, useState } from "react";
import { useStore } from "../store";
import { LAYERS } from "../data/categories";

export default function Intro() {
  const open = useStore((s) => s.introOpen);
  const dismissIntro = useStore((s) => s.dismissIntro);
  const [closing, setClosing] = useState(false);

  const close = useCallback(() => {
    if (closing) return;
    setClosing(true);
    window.setTimeout(dismissIntro, 420);
  }, [closing, dismissIntro]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  if (!open) return null;

  return (
    <div
      className={"intro" + (closing ? " intro-closing" : "")}
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to WikiGaia"
    >
      <div className="intro-inner">
        <div className="intro-eyebrow">An atlas of notable humans</div>
        <h1 className="intro-title">WikiGaia</h1>
        <p className="intro-sub">Every point is a life that began somewhere.</p>
        <p className="intro-p">
          Notable people and the musicians who carried their cultures across the world,
          placed at their birthplaces on a turning Earth. Filter by calling or genre,
          travel through five millennia, and open any country's dossier.
        </p>
        <div className="intro-cats">
          {LAYERS.map((l) => (
            <span className="intro-cat intro-layer" key={l.id}>
              {l.label}
            </span>
          ))}
          <span className="intro-cat intro-layer">More to come</span>
        </div>
        <button className="intro-btn" onClick={close}>
          Enter the atlas
        </button>
        <div className="intro-hint">Drag to turn the Earth · Scroll to zoom · Click a country</div>
        <div className="intro-credit">Data · Wikidata &amp; Wikipedia · Country shapes · Natural Earth</div>
      </div>
    </div>
  );
}
