"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface Coupon {
  code: string;
  description: string;
  discountType: "percentage" | "flat" | "free_shipping";
  discountValue: number;
  maxDiscount?: number;
  minOrder: number;
  validTill: string;
  usageLimit: number;
  usedCount: number;
  category?: string;
  brand?: string;
  active: boolean;
}

interface CouponState {
  appliedCoupon: Coupon | null;
  couponError: string;

  availableCoupons: Coupon[];

  applyCoupon: (code: string, orderTotal: number, cartCategorySlugs?: string[]) => { success: boolean; message: string };
  removeCoupon: () => void;
  getDiscount: (subtotal: number) => number;
  getBestCoupon: (subtotal: number) => Coupon | null;

  /** Replace the list with server truth (GET /modit/coupons). Falls back
   * to the baked-in defaults when the response is empty (offline etc.). */
  hydrateFromServer: (offers: Array<Record<string, unknown>>) => void;

  addCoupon: (coupon: Coupon) => { success: boolean; message: string };
  updateCoupon: (code: string, patch: Partial<Coupon>) => void;
  toggleCoupon: (code: string) => void;
  deleteCoupon: (code: string) => void;
  resetCoupons: () => void;
}

const defaultCoupons: Coupon[] = [
  { code: "FIRST100", description: "₹100 off on first order", discountType: "flat", discountValue: 100, minOrder: 1000, validTill: "2027-12-31", usageLimit: 1, usedCount: 0, active: true },
  { code: "BULK10", description: "10% off on orders above ₹5000", discountType: "percentage", discountValue: 10, maxDiscount: 500, minOrder: 5000, validTill: "2027-12-31", usageLimit: 5, usedCount: 0, active: true },
  { code: "CEMENT50", description: "₹50 off on cement orders", discountType: "flat", discountValue: 50, minOrder: 2000, validTill: "2027-12-31", usageLimit: 3, usedCount: 0, category: "cement", active: true },
  { code: "PAINT15", description: "15% off on paints", discountType: "percentage", discountValue: 15, maxDiscount: 300, minOrder: 1000, validTill: "2027-12-31", usageLimit: 3, usedCount: 0, category: "painting", active: true },
  { code: "FREESHIP", description: "Free delivery on all orders", discountType: "free_shipping", discountValue: 0, minOrder: 0, validTill: "2027-12-31", usageLimit: 10, usedCount: 0, active: true },
  { code: "LIGHT200", description: "₹200 off on lighting above ₹3000", discountType: "flat", discountValue: 200, minOrder: 3000, validTill: "2027-12-31", usageLimit: 2, usedCount: 0, category: "lighting", active: true },
];

function todayIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function isCouponExpired(validTill: string): boolean {
  const clean = validTill.trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return todayIsoDate() > clean;
  }
  const parsed = new Date(validTill);
  return Number.isNaN(parsed.getTime()) ? false : parsed.getTime() < Date.now();
}

export const useCouponStore = create<CouponState>()(
  persist(
    (set, get) => ({
      appliedCoupon: null,
      couponError: "",
      availableCoupons: defaultCoupons,

      applyCoupon: (code, orderTotal, cartCategorySlugs) => {
        // Validate against the live list AND the baked-in defaults: the
        // persisted store may hold a server-hydrated list without the
        // built-in codes, while the backend still honours them at checkout.
        const pool = [...get().availableCoupons, ...defaultCoupons];
        const seen = new Set<string>();
        const coupon = pool.find((c) => {
          const key = c.code.toUpperCase();
          if (seen.has(key)) return false;
          seen.add(key);
          return key === code.toUpperCase() && c.active;
        });
        if (!coupon) {
          set({ couponError: "Invalid coupon code" });
          return { success: false, message: "Invalid coupon code" };
        }
        if (orderTotal < coupon.minOrder) {
          const msg = `Minimum order of ₹${coupon.minOrder} required`;
          set({ couponError: msg });
          return { success: false, message: msg };
        }
        if (coupon.category && Array.isArray(cartCategorySlugs) && cartCategorySlugs.length > 0) {
          const wanted = coupon.category.trim().toLowerCase();
          const hasMatch = cartCategorySlugs.some((slug) => slug.trim().toLowerCase() === wanted);
          if (!hasMatch) {
            const msg = `Valid only on ${coupon.category} items`;
            set({ couponError: msg });
            return { success: false, message: msg };
          }
        }
        if (coupon.usedCount >= coupon.usageLimit) {
          const msg = "Coupon usage limit reached";
          set({ couponError: msg });
          return { success: false, message: msg };
        }
        if (isCouponExpired(coupon.validTill)) {
          const msg = "Coupon has expired";
          set({ couponError: msg });
          return { success: false, message: msg };
        }
        set({
          appliedCoupon: coupon,
          couponError: "",
        });
        return { success: true, message: `Coupon "${coupon.code}" applied!` };
      },

      removeCoupon: () => set({ appliedCoupon: null, couponError: "" }),

      getDiscount: (subtotal) => {
        const coupon = get().appliedCoupon;
        if (!coupon) return 0;
        switch (coupon.discountType) {
          case "flat":
            return Math.min(coupon.discountValue, subtotal);
          case "percentage": {
            const disc = Math.round((subtotal * coupon.discountValue) / 100);
            return coupon.maxDiscount ? Math.min(disc, coupon.maxDiscount) : disc;
          }
          case "free_shipping":
            return 0;
          default:
            return 0;
        }
      },

      getBestCoupon: (subtotal) => {
        const coupons = get().availableCoupons.filter(
          (c) =>
            c.active &&
            !c.category &&
            subtotal >= c.minOrder &&
            c.usedCount < c.usageLimit &&
            !isCouponExpired(c.validTill)
        );
        if (coupons.length === 0) return null;
        const valueOf = (c: Coupon) => {
          if (c.discountType === "flat") return Math.min(c.discountValue, subtotal);
          if (c.discountType === "free_shipping") return subtotal < 5000 ? 250 : 0;
          return Math.min(
            Math.round((subtotal * c.discountValue) / 100),
            c.maxDiscount ?? Infinity
          );
        };
        return coupons.reduce((best, c) => (valueOf(c) > valueOf(best) ? c : best));
      },

      addCoupon: (coupon) => {
        const code = coupon.code.trim().toUpperCase();
        if (!code) return { success: false, message: "Coupon code is required." };
        if (get().availableCoupons.some((c) => c.code.toUpperCase() === code)) {
          return { success: false, message: `Coupon "${code}" already exists.` };
        }
        set((state) => ({ availableCoupons: [{ ...coupon, code }, ...state.availableCoupons] }));
        return { success: true, message: `Coupon "${code}" created.` };
      },

      hydrateFromServer: (offers) => {
        const mapped = offers
          .map((c) => {
            const type = String(c.discount_type || "");
            if (type !== "flat" && type !== "percent" && type !== "ship") return null;
            const left = typeof c.usage_left === "number" ? c.usage_left : null;
            const coupon: Coupon = {
              code: String(c.code || "").toUpperCase(),
              description: String(c.description || ""),
              discountType: type === "flat" ? "flat" : type === "percent" ? "percentage" : "free_shipping",
              discountValue: Number(c.discount_value || 0),
              maxDiscount: typeof c.max_discount === "number" ? c.max_discount : undefined,
              minOrder: Number(c.min_order || 0),
              validTill: typeof c.valid_till === "string" ? c.valid_till : "2027-12-31",
              usageLimit: left ?? 9999,
              usedCount: 0,
              category: typeof c.category === "string" ? c.category : undefined,
              active: true,
            };
            return coupon.code ? coupon : null;
          })
          .filter((c): c is Coupon => c !== null);
        if (mapped.length > 0) {
          // Merge: server truth wins per-code, built-in defaults survive so
          // codes like FREESHIP/FIRST100 stay applicable in the UI
          // (backend checkout remains the authoritative validator).
          const byCode = new Map<string, Coupon>();
          for (const c of defaultCoupons) byCode.set(c.code.toUpperCase(), c);
          for (const c of mapped) byCode.set(c.code.toUpperCase(), c);
          const merged = Array.from(byCode.values());
          set((state) => ({
            availableCoupons: merged,
            appliedCoupon:
              state.appliedCoupon && merged.some((c) => c.code === state.appliedCoupon!.code)
                ? state.appliedCoupon
                : null,
          }));
        }
      },

      updateCoupon: (code, patch) =>
        set((state) => ({
          availableCoupons: state.availableCoupons.map((c) =>
            c.code.toUpperCase() === code.toUpperCase() ? { ...c, ...patch } : c
          ),
        })),

      toggleCoupon: (code) =>
        set((state) => ({
          availableCoupons: state.availableCoupons.map((c) =>
            c.code.toUpperCase() === code.toUpperCase() ? { ...c, active: !c.active } : c
          ),
        })),

      deleteCoupon: (code) =>
        set((state) => ({
          availableCoupons: state.availableCoupons.filter(
            (c) => c.code.toUpperCase() !== code.toUpperCase()
          ),
          appliedCoupon:
            state.appliedCoupon?.code.toUpperCase() === code.toUpperCase() ? null : state.appliedCoupon,
        })),

      resetCoupons: () => set({ availableCoupons: defaultCoupons, appliedCoupon: null, couponError: "" }),
    }),
    {
      name: "modit-coupons",
      partialize: (state) => ({
        appliedCoupon: state.appliedCoupon,
        availableCoupons: state.availableCoupons,
      }),
    }
  )
);
