import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "../store";
import { aggregateCountries, type CountryStats } from "../lib/aggregate";
import { CATEGORY_BY_ID, LAYER_BY_ID } from "../data/categories";
import { formatYear } from "../lib/format";
import type { CategoryId } from "../types";

const SERIF = 'Didot, "Bodoni 72", Georgia, "Times New Roman", serif';
const SANS = '"Avenir Next", Avenir, "Segoe UI", system-ui, sans-serif';
const MONO = '"SF Mono", "JetBrains Mono", Menlo, monospace';
const INK = "#e9e3d5";
const DIM = "rgba(233,227,213,0.56)";
const FAINT = "rgba(233,227,213,0.32)";
const LINE = "rgba(233,227,213,0.14)";

const slug = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

function fit(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 4 && ctx.measureText(t + "…").width > maxWidth) t = t.slice(0, -1);
  return t + "…";
}

function drawCard(
  canvas: HTMLCanvasElement,
  country: CountryStats,
  rank: number,
  total: number,
  noun: string,
) {
  const W = 1080;
  const H = 1350;
  const P = 84;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const width = W - P * 2;
  const spaced = ctx as CanvasRenderingContext2D & { letterSpacing?: string };

  ctx.fillStyle = "#050810";
  ctx.fillRect(0, 0, W, H);

  // masthead
  ctx.fillStyle = INK;
  ctx.font = `400 46px ${SERIF}`;
  ctx.fillText("WikiGaia", P, P + 34);
  ctx.textAlign = "right";
  ctx.fillStyle = FAINT;
  ctx.font = `400 16px ${MONO}`;
  spaced.letterSpacing = "3px";
  ctx.fillText("ATLAS OF NOTABLE HUMANS", W - P, P + 30);
  spaced.letterSpacing = "0px";
  ctx.textAlign = "left";

  ctx.strokeStyle = LINE;
  ctx.beginPath();
  ctx.moveTo(P, P + 82);
  ctx.lineTo(W - P, P + 82);
  ctx.stroke();

  // eyebrow
  ctx.fillStyle = DIM;
  ctx.font = `400 17px ${MONO}`;
  spaced.letterSpacing = "2px";
  ctx.fillText("COUNTRY IDENTITY CARD", P, P + 138);
  ctx.textAlign = "right";
  ctx.fillStyle = FAINT;
  ctx.fillText(
    "NO. " + String(rank).padStart(3, "0") + " / " + total,
    W - P,
    P + 138,
  );
  spaced.letterSpacing = "0px";
  ctx.textAlign = "left";

  // country name
  let size = 116;
  ctx.font = `400 ${size}px ${SERIF}`;
  while (ctx.measureText(country.name).width > width && size > 44) {
    size -= 4;
    ctx.font = `400 ${size}px ${SERIF}`;
  }
  ctx.fillStyle = INK;
  ctx.fillText(country.name, P, P + 270);

  // meta
  ctx.fillStyle = DIM;
  ctx.font = `400 21px ${MONO}`;
  spaced.letterSpacing = "1px";
  ctx.fillText(
    country.count + " " + noun.toUpperCase() + "  ·  " + formatYear(country.minYear) + " – " + formatYear(country.maxYear),
    P,
    P + 320,
  );
  spaced.letterSpacing = "0px";

  // category strip
  const cats = (Object.entries(country.byCat) as [CategoryId, number][]).sort((a, b) => b[1] - a[1]);
  const totalC = cats.reduce((n, [, c]) => n + c, 0) || 1;
  let x = P;
  for (const [cat, n] of cats) {
    const w = (n / totalC) * width;
    ctx.fillStyle = CATEGORY_BY_ID[cat]?.color ?? "#8d99ae";
    ctx.fillRect(x, P + 358, Math.max(w - 2, 2), 10);
    x += w;
  }

  // callings
  const label = (text: string, y: number) => {
    ctx.fillStyle = FAINT;
    ctx.font = `400 16px ${MONO}`;
    spaced.letterSpacing = "2px";
    ctx.fillText(text, P, y);
    spaced.letterSpacing = "0px";
  };

  label("CALLINGS", P + 436);
  const maxCat = cats[0]?.[1] ?? 1;
  cats.slice(0, 5).forEach(([cat, n], i) => {
    const y = P + 482 + i * 62;
    ctx.fillStyle = DIM;
    ctx.font = `400 23px ${SANS}`;
    ctx.fillText(fit(ctx, CATEGORY_BY_ID[cat]?.label ?? cat, width - 150), P, y);
    ctx.textAlign = "right";
    ctx.fillStyle = FAINT;
    ctx.font = `400 20px ${MONO}`;
    ctx.fillText(String(n), W - P, y);
    ctx.textAlign = "left";
    ctx.fillStyle = CATEGORY_BY_ID[cat]?.color ?? "#8d99ae";
    ctx.globalAlpha = 0.55;
    ctx.fillRect(P, y + 14, (n / maxCat) * width, 3);
    ctx.globalAlpha = 1;
  });

  // most notable
  label("MOST NOTABLE", P + 836);
  country.people.slice(0, 3).forEach((p, i) => {
    const y = P + 896 + i * 70;
    ctx.fillStyle = FAINT;
    ctx.font = `400 19px ${MONO}`;
    ctx.fillText(formatYear(p.year), P, y);
    ctx.fillStyle = INK;
    ctx.font = `400 34px ${SERIF}`;
    ctx.fillText(fit(ctx, p.name, width - 130), P + 130, y);
  });

  // footer
  ctx.strokeStyle = LINE;
  ctx.beginPath();
  ctx.moveTo(P, H - P - 66);
  ctx.lineTo(W - P, H - P - 66);
  ctx.stroke();
  ctx.fillStyle = FAINT;
  ctx.font = `400 14px ${MONO}`;
  spaced.letterSpacing = "1.5px";
  ctx.fillText("EVERY POINT IS A LIFE THAT BEGAN SOMEWHERE", P, H - P - 26);
  ctx.textAlign = "right";
  ctx.fillText("WIKIDATA · WIKIPEDIA", W - P, H - P - 26);
  spaced.letterSpacing = "0px";
  ctx.textAlign = "left";
}

export default function IdentityCard({ country }: { country: string }) {
  const people = useStore((s) => s.people);
  const closeModal = useStore((s) => s.closeModal);
  const layer = LAYER_BY_ID[useStore((s) => s.layerId)];
  const stats = useMemo(() => aggregateCountries(people), [people]);
  const info = stats.get(country);
  const rank = useMemo(
    () => [...stats.values()].filter((c) => c.count > (info?.count ?? 0)).length + 1,
    [stats, info],
  );
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [canShare, setCanShare] = useState(false);

  useEffect(() => {
    if (canvasRef.current && info) drawCard(canvasRef.current, info, rank, stats.size, layer.entryNoun);
  }, [info, rank, stats.size, layer.entryNoun]);

  useEffect(() => {
    const nav = navigator as Navigator & { canShare?: (data?: ShareData) => boolean };
    setCanShare(typeof nav.canShare === "function" && typeof nav.share === "function");
  }, []);

  if (!info) return null;

  const fileName = "wikigaia-" + slug(country) + ".png";

  const download = () => {
    canvasRef.current?.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = fileName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }, "image/png");
  };

  const share = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
    if (!blob) return;
    const file = new File([blob], fileName, { type: "image/png" });
    const nav = navigator as Navigator & { canShare?: (data?: ShareData) => boolean };
    try {
      if (nav.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: country + " · WikiGaia" });
      }
    } catch {
      /* user cancelled */
    }
  };

  return (
    <div
      className="modal-backdrop"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) closeModal();
      }}
    >
      <div className="modal identity-modal" role="dialog" aria-modal="true" aria-label={"Identity card for " + country}>
        <div className="modal-head">
          <span className="panel-eyebrow">Identity card</span>
          <button className="panel-close" onClick={closeModal} aria-label="Close">
            ×
          </button>
        </div>
        <canvas ref={canvasRef} className="identity-preview" />
        <div className="identity-actions">
          <button className="identity-download" onClick={download}>
            Download PNG
          </button>
          {canShare && (
            <button className="control-btn" onClick={share}>
              Share
            </button>
          )}
        </div>
      </div>
    </div>
  );
}