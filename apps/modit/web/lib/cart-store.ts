"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Product } from "./product-data.ts";
import { resolveProduct } from "./pricing.ts";

export interface CartItem {
  product: Product;
  quantity: number;
  addedAt: number;
  variantId?: string;
  shade?: string;
  unitPrice?: number;
}

/** Live unit price: admin overrides + active sale always win over the add-time snapshot. */
export function getLiveUnitPrice(item: CartItem): number {
  const resolved = resolveProduct(item.product);
  if (item.variantId) {
    const variant = resolved.variants?.find((v) => v.id === item.variantId);
    if (variant) return variant.price;
  }
  return resolved.price;
}

export function getBulkUnitPrice(item: CartItem): number {
  const resolved = resolveProduct(item.product);
  const unitPrice = getLiveUnitPrice(item);
  const matched = item.variantId
    ? resolved.variants?.find((v) => v.id === item.variantId)
    : undefined;
  const allowProductFallback =
    !item.variantId || (matched != null && matched.id === resolved.defaultVariantId);
  const bulk = matched?.bulkPrice ?? (allowProductFallback ? resolved.bulkPrice : undefined);
  const bulkMin = matched?.bulkMinQty ?? (allowProductFallback ? resolved.bulkMinQty : undefined);
  if (bulk != null && bulkMin != null && item.quantity >= bulkMin) {
    return bulk;
  }
  return unitPrice;
}

export function isBulkApplied(item: CartItem): boolean {
  const effective = getBulkUnitPrice(item);
  const unitPrice = getLiveUnitPrice(item);
  return effective < unitPrice;
}

export function bulkSavingsForItem(item: CartItem): number {
  const unitPrice = getLiveUnitPrice(item);
  const effective = getBulkUnitPrice(item);
  return (unitPrice - effective) * item.quantity;
}

export interface SavedItem {
  product: Product;
  savedAt: number;
  quantity?: number;
  variantId?: string;
  shade?: string;
  unitPrice?: number;
}

function lineMatches(
  entry: { product: { sku?: string; id: string }; variantId?: string; shade?: string },
  productId: string,
  variantId?: string,
  shade?: string,
  strictVariantShade = false
): boolean {
  const idMatch = entry.product.id === productId || entry.product.sku === productId;
  if (!idMatch) return false;
  if (strictVariantShade) {
    return (entry.variantId || "") === (variantId || "") && (entry.shade || "") === (shade || "");
  }
  if (variantId !== undefined && (entry.variantId || null) !== (variantId || null)) return false;
  if (shade !== undefined && (entry.shade || null) !== (shade || null)) return false;
  return true;
}

interface CartState {
  items: CartItem[];
  savedItems: SavedItem[];
  pincode: string;

  addItem: (product: Product, quantity?: number, variantId?: string, shade?: string) => void;
  removeItem: (productId: string, variantId?: string, shade?: string) => void;
  updateQuantity: (productId: string, quantity: number, variantId?: string, shade?: string) => void;
  stepDown: (productId: string, variantId?: string, shade?: string) => void;
  clearCart: () => void;

  saveForLater: (productId: string, variantId?: string, shade?: string) => void;
  moveToCart: (productId: string, variantId?: string, shade?: string) => void;
  removeSaved: (productId: string, variantId?: string, shade?: string) => void;

  setPincode: (pincode: string) => void;

  getCartTotal: () => number;
  getCartMRP: () => number;
  getCartDiscount: () => number;
  getBulkSavings: () => number;
  getCartGST: () => number;
  getCartCount: () => number;
  getCartShipping: () => number;
  getCartGrandTotal: () => number;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      savedItems: [],
      pincode: "110001",

      addItem: (product, quantity = 1, variantId, shade) => {
        set((state) => {
          const variant = variantId ? product.variants?.find((v) => v.id === variantId) : null;
          const stockCap = variant?.stockLevel ?? product.stockLevel;
          const unitPrice = variant?.price ?? product.price;
          // Merge identity must survive the TWO product sources that can feed
          // the cart (static catalog slugs vs backend UUIDs share a SKU but
          // differ in id). SKU is the stable key; id is the fallback for
          // sources without one.
          const keyOf = (p: { sku?: string; id: string }) => p.sku || p.id;
          const key = `${keyOf(product)}:${variantId || "default"}:${shade || "default"}`;
          const sameLine = (i: { product: { sku?: string; id: string }; variantId?: string; shade?: string }) =>
            `${keyOf(i.product)}:${i.variantId || "default"}:${i.shade || "default"}` === key;
          const existing = state.items.find(sameLine);
          if (existing) {
            return {
              items: state.items.map((i) =>
                sameLine(i)
                  ? { ...i, quantity: Math.min(i.quantity + quantity, variant?.stockLevel ?? product.stockLevel), unitPrice, shade: shade || i.shade }
                  : i
              ),
            };
          }
          // If adding with a shade, upgrade any existing unshaded line for this product/variant
          if (shade) {
            const unshadedIndex = state.items.findIndex(
              (i) => keyOf(i.product) === keyOf(product) && (i.variantId || "default") === (variantId || "default") && !i.shade
            );
            if (unshadedIndex !== -1) {
              return {
                items: state.items.map((i, idx) =>
                  idx === unshadedIndex
                    ? { ...i, shade, unitPrice, quantity: stockCap > 0 ? Math.min(Math.max(i.quantity, quantity), stockCap) : Math.max(i.quantity, quantity) }
                    : i
                ),
              };
            }
          }
          if (stockCap <= 0) return state;
          return {
            items: [...state.items, { product, quantity: Math.min(Math.max(1, quantity), stockCap), addedAt: Date.now(), variantId, shade, unitPrice }],
          };
        });
      },

      removeItem: (productId, variantId, shade) => {
        set((state) => ({
          items: state.items.filter((i) => !lineMatches(i, productId, variantId, shade)),
        }));
      },

      updateQuantity: (productId, quantity, variantId, shade) => {
        set((state) => {
          if (quantity <= 0) {
            return {
              items: state.items.filter((i) => !lineMatches(i, productId, variantId, shade)),
            };
          }
          return {
            items: state.items.map((i) =>
              lineMatches(i, productId, variantId, shade)
                ? { ...i, quantity: Math.min(quantity, i.variantId ? (i.product.variants?.find((v) => v.id === i.variantId)?.stockLevel ?? i.product.stockLevel) : i.product.stockLevel) }
                : i
            ),
          };
        });
      },

      clearCart: () => set({ items: [] }),

      stepDown: (productId, variantId, shade) => {
        set((state) => {
          const idx = state.items.findIndex(
            (i) =>
              (i.product.id === productId || i.product.sku === productId) &&
              (variantId !== undefined ? (i.variantId ?? null) === (variantId ?? null) : true) &&
              (shade !== undefined ? (i.shade ?? null) === (shade ?? null) : true)
          );
          if (idx < 0) return state;
          const line = state.items[idx];
          if (line.quantity <= 1) {
            return { items: state.items.filter((_, j) => j !== idx) };
          }
          const items = [...state.items];
          items[idx] = { ...line, quantity: line.quantity - 1 };
          return { items };
        });
      },

      saveForLater: (productId, variantId, shade) => {
        const strict = variantId !== undefined || shade !== undefined;
        set((state) => {
          const item = state.items.find((i) => lineMatches(i, productId, variantId, shade, strict));
          if (!item) return state;
          return {
            items: state.items.filter((i) => !lineMatches(i, productId, variantId, shade, strict)),
            savedItems: [
              ...state.savedItems.filter((s) =>
                strict
                  ? !lineMatches(s, productId, variantId, shade, true)
                  : !(s.product.id === productId || s.product.sku === productId)
              ),
              {
                product: item.product,
                savedAt: Date.now(),
                quantity: item.quantity,
                variantId: item.variantId,
                shade: item.shade,
                unitPrice: item.unitPrice,
              },
            ],
          };
        });
      },

      moveToCart: (productId, variantId, shade) => {
        const strict = variantId !== undefined || shade !== undefined;
        set((state) => {
          const saved = state.savedItems.find((s) => lineMatches(s, productId, variantId, shade, strict));
          if (!saved) return state;
          const remainingSaved = state.savedItems.filter((s) => !lineMatches(s, productId, variantId, shade, strict));
          const restoreQty = Math.max(1, saved.quantity ?? 1);
          const stockCap =
            (saved.variantId
              ? saved.product.variants?.find((v) => v.id === saved.variantId)?.stockLevel
              : undefined) ?? saved.product.stockLevel;
          const existing = state.items.find((i) =>
            lineMatches(i, saved.product.sku || saved.product.id, saved.variantId || "", saved.shade || "", true)
          );
          if (existing) {
            return {
              savedItems: remainingSaved,
              items: state.items.map((i) =>
                i === existing
                  ? { ...i, quantity: Math.min(i.quantity + restoreQty, stockCap) }
                  : i
              ),
            };
          }
          return {
            savedItems: remainingSaved,
            items: [
              ...state.items,
              {
                product: saved.product,
                quantity: Math.min(restoreQty, stockCap),
                addedAt: Date.now(),
                variantId: saved.variantId,
                shade: saved.shade,
                unitPrice: saved.unitPrice,
              },
            ],
          };
        });
      },

      removeSaved: (productId, variantId, shade) => {
        const strict = variantId !== undefined || shade !== undefined;
        set((state) => ({
          savedItems: state.savedItems.filter((s) => !lineMatches(s, productId, variantId, shade, strict)),
        }));
      },

      setPincode: (pincode) => set({ pincode }),

      getCartTotal: () => {
        return get().items.reduce((sum, i) => sum + getBulkUnitPrice(i) * i.quantity, 0);
      },

      getCartMRP: () => {
        return get().items.reduce((sum, i) => {
          const resolved = resolveProduct(i.product);
          const variant = i.variantId ? resolved.variants?.find((v) => v.id === i.variantId) : null;
          return sum + (variant?.mrp ?? resolved.mrp) * i.quantity;
        }, 0);
      },

      getCartDiscount: () => {
        return get().getCartMRP() - get().getCartTotal();
      },

      getBulkSavings: () => {
        return get().items.reduce((sum, i) => sum + bulkSavingsForItem(i), 0);
      },

      getCartGST: () => {
        return get().items.reduce(
          (sum, i) => sum + getBulkUnitPrice(i) * i.quantity * (resolveProduct(i.product).gstRate / 100),
          0
        );
      },

      getCartCount: () => {
        return get().items.reduce((sum, i) => sum + i.quantity, 0);
      },

      getCartShipping: () => {
        const total = get().getCartTotal();
        if (total >= 5000) return 0;
        return 250;
      },

      getCartGrandTotal: () => {
        const state = get();
        return state.getCartTotal() + state.getCartGST() + state.getCartShipping();
      },
    }),
    {
      name: "modit-cart",
      partialize: (state) => ({
        items: state.items,
        savedItems: state.savedItems,
        pincode: state.pincode,
      }),
      // Guard against stale/corrupt persisted shapes (e.g. after a Product
      // shape change across deploys): drop lines that cannot render safely
      // instead of crashing every page that reads the cart.
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        const valid = (i: {
          product?: { name?: unknown; price?: unknown } | null;
          quantity?: unknown;
        }) =>
          !!i &&
          typeof i === "object" &&
          !!i.product &&
          typeof i.product === "object" &&
          typeof i.product.name === "string" &&
          Number.isFinite(i.product.price) &&
          Number.isFinite(i.quantity) &&
          (i.quantity as number) > 0;
        if (Array.isArray(state.items)) state.items = state.items.filter(valid);
        if (Array.isArray(state.savedItems)) state.savedItems = state.savedItems.filter(valid);
      },
    }
  )
);
