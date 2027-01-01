import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildProductShareText, buildWhatsAppShareUrl } from "./share-product.ts";

describe("product share text", () => {
  it("includes name, price, MRP and link", () => {
    const text = buildProductShareText({
      name: "ACC Cement 50kg",
      price: 370,
      mrp: 400,
      url: "https://modit.in/products/acc-cement-50kg",
    });
    assert.match(text, /ACC Cement 50kg/);
    assert.match(text, /₹370/);
    assert.match(text, /MRP ₹400/);
    assert.match(text, /https:\/\/modit\.in\/products\/acc-cement-50kg/);
  });

  it("omits MRP when absent or not above price", () => {
    const noMrp = buildProductShareText({
      name: "Dr Fixit 1L",
      price: 499,
      url: "https://modit.in/products/dr-fixit-1l",
    });
    assert.doesNotMatch(noMrp, /MRP/);
    const equal = buildProductShareText({
      name: "Roff Tile Glue",
      price: 350,
      mrp: 350,
      url: "https://modit.in/products/roff",
    });
    assert.doesNotMatch(equal, /MRP/);
  });

  it("formats Indian prices with commas", () => {
    const text = buildProductShareText({
      name: "Luminous Inverter Kit",
      price: 18999,
      url: "https://modit.in/products/inverter-kit",
    });
    assert.match(text, /₹18,999/);
  });

  it("whatsapp url encodes the full message", () => {
    const url = buildWhatsAppShareUrl("ACC Cement 50kg — ₹370\nOrder on MODIT: https://modit.in/p");
    assert.equal(url.startsWith("https://wa.me/?text="), true);
    assert.match(url, /%E2%82%B9/); // ₹ encoded
    assert.match(url, /%0A/); // newline encoded
    assert.equal(decodeURIComponent(url.split("text=")[1]), "ACC Cement 50kg — ₹370\nOrder on MODIT: https://modit.in/p");
  });
});
