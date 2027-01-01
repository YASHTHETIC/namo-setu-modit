/**
 * Product share helpers (WhatsApp-first for Indian site teams).
 * Pure + testable: message text carries name + live price so a forwarded
 * quote is useful without opening the link.
 */

export interface ShareProductInput {
  name: string;
  price: number;
  mrp?: number | null;
  url: string;
}

function inr(n: number): string {
  return "₹" + Math.round(n).toLocaleString("en-IN");
}

export function buildProductShareText({ name, price, mrp, url }: ShareProductInput): string {
  const cleanName = name.trim();
  const pricePart =
    mrp && mrp > price ? `${inr(price)} (MRP ${inr(mrp)})` : inr(price);
  return `${cleanName} — ${pricePart}\nOrder on MODIT: ${url}`;
}

export function buildWhatsAppShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
