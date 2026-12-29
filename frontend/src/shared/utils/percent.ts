/** Share of `whole` represented by `part`, or null when a percent cannot be computed. */
export function ratioPercent(part: number, whole: number): number | null {
  if (!Number.isFinite(part) || !Number.isFinite(whole) || whole <= 0) return null;
  return (part / whole) * 100;
}

/** One decimal when needed: 2/3 → 66.7%, 1/2 → 50%. */
export function formatPercent(part: number, whole: number): string {
  return formatRate(ratioPercent(part, whole));
}

export function formatRate(rate: number | null | undefined): string {
  if (rate == null || !Number.isFinite(rate)) return "—";
  const rounded = Math.round(rate * 10) / 10;
  return `${Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)}%`;
}
