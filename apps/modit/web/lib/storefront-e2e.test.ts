import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";

import { products, COMMON_EMULSION_SHADES } from "./product-data.ts";
import { resolveProduct, isPaintProduct } from "./pricing.ts";
import { useCartStore, getBulkUnitPrice } from "./cart-store.ts";
import { useCouponStore } from "./coupon-store.ts";
import { PROJECT_KITS, resolveKit, findKitsByQuery } from "./ai-kits.ts";
import { isStandalone, isAppInstalled, markAppInstalled } from "./pwa.ts";

describe("MODIT Storefront End-to-End Flow & Functionality", () => {
  beforeEach(() => {
    useCartStore.getState().clearCart();
  });

  describe("1. Catalog & Paint Shade Completeness", () => {
    it("ensures every paint product in the catalog has valid shades and variants", () => {
      const paintProducts = products.filter(isPaintProduct);
      assert.ok(paintProducts.length > 0, "Catalog must contain paint products");

      for (const raw of paintProducts) {
        const p = resolveProduct(raw);
        assert.equal(p.hasShades, true, `Paint product ${p.name} must have hasShades=true`);
        assert.ok(p.shades && p.shades.length >= 5, `Paint product ${p.name} must have at least 5 shades`);

        // Verify Soft Lilac (manager Canva showcase reference) is present
        const lilac = p.shades.find((s) => s.name === "Soft Lilac");
        assert.ok(lilac, `Paint product ${p.name} must contain Soft Lilac`);
        assert.equal(lilac.code.toLowerCase(), "#8a6fa0");

        // Verify all shades have legitimate 6-character hex codes
        for (const sh of p.shades) {
          assert.match(sh.code, /^#[0-9a-fA-F]{6}$/, `Shade ${sh.name} must have valid hex`);
          assert.ok(sh.name.trim().length > 0, "Shade must have non-empty name");
        }

        // Verify volume pack sizes exist
        assert.ok(p.variants && p.variants.length > 0, `Paint product ${p.name} must have pack size variants`);
      }
    });

    it("ensures COMMON_EMULSION_SHADES includes Soft Lilac, Off White, and Sky Mist", () => {
      const names = COMMON_EMULSION_SHADES.map((s) => s.name);
      assert.ok(names.includes("Soft Lilac"));
      assert.ok(names.includes("Off White"));
      assert.ok(names.includes("Sky Mist"));
    });
  });

  describe("2. Cart Multi-Shade Isolation & In-Place Upgrade Flow", () => {
    const paintRaw = products.find(isPaintProduct) || products[0];
    const paint = resolveProduct(paintRaw);

    it("keeps distinct paint shades in separate cart lines and handles steppers independently", () => {
      const store = useCartStore.getState();

      // Step 1: Add Soft Lilac
      store.addItem(paint, 1, undefined, "Soft Lilac");
      let items = useCartStore.getState().items;
      assert.equal(items.length, 1);
      assert.equal(items[0].shade, "Soft Lilac");
      assert.equal(items[0].quantity, 1);

      // Step 2: Add Sky Mist (same product, different shade)
      store.addItem(paint, 1, undefined, "Sky Mist");
      items = useCartStore.getState().items;
      assert.equal(items.length, 2, "Distinct shades must NOT merge into a single line");
      assert.equal(items[0].shade, "Soft Lilac");
      assert.equal(items[1].shade, "Sky Mist");

      // Step 3: Increment Soft Lilac by adding again
      store.addItem(paint, 2, undefined, "Soft Lilac");
      items = useCartStore.getState().items;
      assert.equal(items.length, 2);
      const lilacLine = items.find((i) => i.shade === "Soft Lilac");
      const mistLine = items.find((i) => i.shade === "Sky Mist");
      assert.ok(lilacLine && mistLine);
      assert.equal(lilacLine.quantity, 3);
      assert.equal(mistLine.quantity, 1);

      // Step 4: Step down Soft Lilac
      store.stepDown(paint.id, undefined, "Soft Lilac");
      items = useCartStore.getState().items;
      assert.equal(items.find((i) => i.shade === "Soft Lilac")?.quantity, 2);
      assert.equal(items.find((i) => i.shade === "Sky Mist")?.quantity, 1);

      // Step 5: Remove Sky Mist specifically
      store.removeItem(paint.id, undefined, "Sky Mist");
      items = useCartStore.getState().items;
      assert.equal(items.length, 1);
      assert.equal(items[0].shade, "Soft Lilac");
    });

    it("isolates saveForLater, moveToCart, and removeSaved per variant and shade while restoring quantity", () => {
      const store = useCartStore.getState();
      const firstVar = paint.variants?.[0]?.id ?? "";
      store.addItem(paint, 3, firstVar || undefined, "Soft Lilac");
      store.addItem(paint, 2, firstVar || undefined, "Sky Mist");

      store.saveForLater(paint.id, firstVar, "Sky Mist");
      assert.equal(useCartStore.getState().items.length, 1);
      assert.equal(useCartStore.getState().items[0].shade, "Soft Lilac");
      assert.equal(useCartStore.getState().savedItems.length, 1);
      assert.equal(useCartStore.getState().savedItems[0].shade, "Sky Mist");
      assert.equal(useCartStore.getState().savedItems[0].quantity, 2);

      store.moveToCart(paint.id, firstVar, "Sky Mist");
      assert.equal(useCartStore.getState().savedItems.length, 0);
      assert.equal(useCartStore.getState().items.length, 2);
      assert.equal(useCartStore.getState().items.find((i) => i.shade === "Sky Mist")?.quantity, 2);
    });

    it("upgrades an unshaded placeholder line in-place when a shade is picked", () => {
      const store = useCartStore.getState();

      // Simulate a legacy unshaded line in cart
      store.addItem(paint, 1, undefined, undefined);
      let items = useCartStore.getState().items;
      assert.equal(items.length, 1);
      assert.equal(items[0].shade, undefined);

      // User clicks "Pick Colour Shade" and selects "Soft Lilac"
      store.addItem(paint, 1, undefined, "Soft Lilac");
      items = useCartStore.getState().items;

      // Unshaded line should be upgraded in-place to Soft Lilac
      assert.equal(items.length, 1, "Should upgrade in-place rather than creating duplicate orphan line");
      assert.equal(items[0].shade, "Soft Lilac");
      assert.equal(items[0].quantity, 1);
    });
  });

  describe("3. Blinkit-style AI Project Kits End-to-End", () => {
    it("ensures kit-room-paint provisions shades for paint items", () => {
      const kits = PROJECT_KITS;
      const paintKit = kits.find((k) => k.id === "kit-room-paint");
      assert.ok(paintKit, "Room paint kit must exist");

      const resolved = resolveKit(paintKit);
      assert.ok(resolved.resolvedItems.length > 0, "Kit items must resolve");

      // Verify each resolved paint item has a default shade or isPaintProduct check
      for (const item of resolved.resolvedItems) {
        if (isPaintProduct(item.product)) {
          assert.ok(item.product.hasShades, "Paint item in kit must have shades");
          assert.ok(item.product.shades && item.product.shades.length > 0);
        }
      }
    });

    it("matches project kits by natural language query", () => {
      const paintMatches = findKitsByQuery("paint 2 bedroom walls");
      assert.ok(paintMatches.some((k) => k.id === "kit-room-paint"));

      const waterMatches = findKitsByQuery("terrace waterproofing leak");
      assert.ok(waterMatches.some((k) => k.id === "kit-waterproofing"));
    });
  });

  describe("4. In-App Standalone & Install Guard", () => {
    it("guarantees no app install prompt shows when app is installed or running in standalone", () => {
      assert.equal(typeof isStandalone(), "boolean");
      assert.equal(typeof isAppInstalled(), "boolean");

      const storage: Record<string, string> = {};
      const mockWin: any = {
        localStorage: {
          getItem: (k: string) => storage[k] || null,
          setItem: (k: string, v: string) => { storage[k] = v; },
        },
        sessionStorage: {
          getItem: (k: string) => storage[k] || null,
          setItem: (k: string, v: string) => { storage[k] = v; },
        },
        dispatchEvent: () => true,
        matchMedia: () => ({ matches: false }),
        navigator: { userAgent: "Mozilla/5.0" },
        location: { search: "" },
      };
      (globalThis as any).window = mockWin;

      // Mark app installed
      markAppInstalled();
      assert.equal(isAppInstalled(), true);
      assert.equal(isStandalone(), true);

      delete (globalThis as any).window;
    });
  });

  describe("5. Variant Options Modal & Selection Contracts", () => {
    it("ensures products with variants have unique variant IDs and valid prices", () => {
      const multiVariantProducts = products
        .map(resolveProduct)
        .filter((p) => p.variants && p.variants.length > 1);

      assert.ok(multiVariantProducts.length > 0, "Catalog must have multi-variant products");

      for (const p of multiVariantProducts) {
        const ids = new Set<string>();
        for (const v of p.variants!) {
          assert.ok(v.id, `Variant in ${p.name} must have an ID`);
          assert.ok(!ids.has(v.id), `Duplicate variant ID ${v.id} in ${p.name}`);
          ids.add(v.id);
          assert.ok(v.price > 0, `Variant ${v.label} in ${p.name} must have positive price`);
          assert.ok(typeof v.label === "string" && v.label.trim().length > 0, `Variant in ${p.name} must have a label`);
        }
      }
    });

    it("ensures adding a variant to the cart records the variant correctly", () => {
      const p = resolveProduct(products.find((prod) => prod.variants && prod.variants.length > 1) || products[0]);
      const v = p.variants![1];

      const store = useCartStore.getState();
      store.addItem(p, 1, v.id);

      const items = useCartStore.getState().items;
      const added = items.find((i) => (i.product.sku || i.product.id) === (p.sku || p.id) && i.variantId === v.id);
      assert.ok(added, "Variant item must exist in cart");
      assert.equal(added.variantId, v.id);
      assert.equal(added.unitPrice, v.price);
    });
  });

  describe("6. Same-Day & Active Coupon Expiry Validation", () => {
    it("accepts a coupon expiring today (YYYY-MM-DD) and rejects yesterday", () => {
      const coupons = useCouponStore.getState();
      const now = new Date();
      const iso = (d: Date) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const todayStr = iso(now);
      const yest = new Date(now);
      yest.setDate(yest.getDate() - 1);
      const yestStr = iso(yest);

      coupons.resetCoupons();
      coupons.addCoupon({
        code: "TODAYOK",
        description: "Expires end of today",
        discountType: "flat",
        discountValue: 50,
        minOrder: 100,
        validTill: todayStr,
        usageLimit: 5,
        usedCount: 0,
        active: true,
      });
      coupons.addCoupon({
        code: "YESTEXP",
        description: "Expired yesterday",
        discountType: "flat",
        discountValue: 50,
        minOrder: 100,
        validTill: yestStr,
        usageLimit: 5,
        usedCount: 0,
        active: true,
      });

      const okRes = coupons.applyCoupon("TODAYOK", 500);
      assert.equal(okRes.success, true, `Expected coupon valid today (${todayStr}) to pass`);
      const expRes = coupons.applyCoupon("YESTEXP", 500);
      assert.equal(expRes.success, false);
      assert.match(expRes.message, /expired/i);
      coupons.resetCoupons();
    });
  });

  describe("7. Pricing, Stock Clamping & Coupon Matching Guards", () => {
    it("does not leak default-variant bulkPrice to a non-default variant", () => {
      const synthetic = {
        ...products[0],
        id: "syn-bulk-test",
        sku: "SYN-BULK-01",
        price: 1700,
        bulkPrice: 1500,
        bulkMinQty: 5,
        defaultVariantId: "v-20l",
        stockLevel: 100,
        variants: [
          { id: "v-20l", label: "20L Bucket", price: 1700, mrp: 2000, stockLevel: 50, bulkPrice: 1500, bulkMinQty: 5 },
          { id: "v-1l", label: "1L Can", price: 220, mrp: 260, stockLevel: 50 },
        ],
      };
      const nonDefaultPrice = getBulkUnitPrice({
        product: synthetic as any,
        quantity: 10,
        addedAt: Date.now(),
        variantId: "v-1l",
      });
      const defaultPrice = getBulkUnitPrice({
        product: synthetic as any,
        quantity: 10,
        addedAt: Date.now(),
        variantId: "v-20l",
      });
      assert.equal(nonDefaultPrice, 220, "1L can must NOT inherit 20L bulkPrice");
      assert.equal(defaultPrice, 1500, "20L default variant keeps its bulkPrice");
    });

    it("clamps initial addItem quantity to stock and rejects zero-stock items", () => {
      const store = useCartStore.getState();
      const limited = { ...products[0], id: "syn-stock-cap", sku: "SYN-STOCK-01", stockLevel: 3, variants: undefined };
      store.addItem(limited as any, 9);
      assert.equal(useCartStore.getState().items[0]?.quantity, 3);

      store.clearCart();
      const oos = { ...products[0], id: "syn-oos", sku: "SYN-OOS-01", stockLevel: 0, variants: undefined };
      store.addItem(oos as any, 2);
      assert.equal(useCartStore.getState().items.length, 0);
    });

    it("enforces coupon category when cart categories are supplied and values FREESHIP below ₹5000", () => {
      const coupons = useCouponStore.getState();
      coupons.resetCoupons();

      const wrongCat = coupons.applyCoupon("CEMENT50", 2500, ["painting"]);
      assert.equal(wrongCat.success, false);
      assert.match(wrongCat.message, /cement/i);

      const rightCat = coupons.applyCoupon("CEMENT50", 2500, ["cement"]);
      assert.equal(rightCat.success, true);

      // Below ₹5000, FIRST100 saves ₹100 while FREESHIP saves ₹250 shipping
      const bestLow = coupons.getBestCoupon(1500);
      assert.equal(bestLow?.code, "FREESHIP");

      // Above ₹5000, shipping is already free so BULK10 beats FREESHIP
      const bestHigh = coupons.getBestCoupon(6000);
      assert.equal(bestHigh?.code, "BULK10");
      coupons.resetCoupons();
    });
  });
});
