export const formatYear = (y: number): string =>
  y < 0 ? `${Math.abs(Math.round(y))} BCE` : `${Math.round(y)}`;

export const formatNumber = (n: number): string => Math.round(n).toLocaleString("en-US");

export function eraOf(y: number): string {
  if (y < -1000) return "Antiquity";
  if (y < 500) return "Classical world";
  if (y < 1450) return "Medieval world";
  if (y < 1650) return "Renaissance & exploration";
  if (y < 1800) return "Enlightenment";
  if (y < 1900) return "Industrial age";
  if (y < 1945) return "Modern age";
  return "Contemporary";
}
