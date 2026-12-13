/** Money formatting and the expected-revenue formula shared with the backend. */

/** Full money: 12500 → "$12,500". */
export function formatMoney(value: number): string {
  const abs = Math.abs(Math.trunc(value));
  const formatted = abs.toLocaleString("en-US");
  return value < 0 ? `-$${formatted}` : `$${formatted}`;
}

/** Chart-axis money: 150000 → "$150k". */
export function formatAxisMoney(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1000) {
    const k = Math.round(value / 1000);
    return `$${k}k`;
  }
  return formatMoney(value);
}

/**
 * Whole-dollar expected revenue: half-up integer, same as backend/stages.py.
 * `(value * probability + 50) // 100`
 */
export function expectedRevenue(value: number, probability: number): number {
  return Math.floor((value * probability + 50) / 100);
}
