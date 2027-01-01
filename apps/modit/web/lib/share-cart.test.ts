import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildCartShareText, buildWhatsAppShareUrl } from "./share-cart.ts";

describe("cart WhatsApp quote", () => {
  it("lists items with qty, line totals, grand total and savings", () => {
    const text = buildCartShareText(
      [
        { name: "ACC Cement 50kg", quantity: 2, unitPrice: 370 },
        { name: "Dr Fixit 1L", quantity: 1, unitPrice: 499 },
      ],
      { total: 1239, savings: 120, url: "https://modit.in/cart" },
    );
    assert.match(text, /MODIT Order Quote/);
    assert.match(text, /ACC Cement 50kg × 2 — ₹740/);
    assert.match(text, /Dr Fixit 1L × 1 — ₹499/);
    assert.match(text, /Total: ₹1,239 \(You save ₹120\)/);
    assert.match(text, /https:\/\/modit\.in\/cart/);
  });

  it("omits savings when zero", () => {
    const text = buildCartShareText(
      [{ name: "Roff Glue", quantity: 1, unitPrice: 350 }],
      { total: 350, url: "https://modit.in/cart" },
    );
    assert.doesNotMatch(text, /save/i);
  });

  it("caps long carts with a remainder line", () => {
    const lines = Array.from({ length: 20 }, (_, i) => ({
      name: `Item ${i + 1}`,
      quantity: 1,
      unitPrice: 100,
    }));
    const text = buildCartShareText(lines, { total: 2000, url: "https://modit.in/cart" });
    assert.match(text, /and 5 more items/);
    assert.equal(text.split("\n").filter((l) => l.startsWith("•")).length, 16);
  });

  it("whatsapp url encodes the message", () => {
    const url = buildWhatsAppShareUrl(buildCartShareText(
      [{ name: "ACC Cement 50kg", quantity: 1, unitPrice: 370 }],
      { total: 370, url: "https://modit.in/cart" },
    ));
    assert.equal(url.startsWith("https://wa.me/?text="), true);
    assert.match(url, /%E2%82%B9/);
  });
});
