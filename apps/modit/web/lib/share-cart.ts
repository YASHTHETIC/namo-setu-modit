/**
 * WhatsApp cart-quote sharing: turns the live cart into a readable quote
 * message (item × qty × line total + grand total) a buyer can forward to
 * their contractor/engineer/partner for approval before ordering.
 * Pure + testable; the click handler builds the URL at tap time.
 */

export interface CartShareLine {
  name: string;
  quantity: number;
  /** Effective unit price (bulk-aware), rupees. */
  unitPrice: number;
}

const MAX_LINES = 15;

function inr(n: number): string {
  return "₹" + Math.round(n).toLocaleString("en-IN");
}

export function buildCartShareText(
  lines: CartShareLine[],
  opts: { total: number; savings?: number; url: string },
): string {
  const shown = lines.slice(0, MAX_LINES);
  const rows = shown.map(
    (l) => `• ${l.name.trim()} × ${l.quantity} — ${inr(l.unitPrice * l.quantity)}`,
  );
  if (lines.length > MAX_LINES) {
    rows.push(`• …and ${lines.length - MAX_LINES} more items`);
  }
  const savingsPart = opts.savings && opts.savings > 0 ? ` (You save ${inr(opts.savings)})` : "";
  return [
    "MODIT Order Quote",
    ...rows,
    `Total: ${inr(opts.total)}${savingsPart}`,
    `View cart: ${opts.url}`,
  ].join("\n");
}

export function buildWhatsAppShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
