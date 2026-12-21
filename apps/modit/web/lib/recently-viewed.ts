"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Product } from "./product-data";

interface RecentlyViewedState {
  items: { product: Product; viewedAt: number }[];
  addProduct: (product: Product) => void;
  getRecent: (limit?: number) => { product: Product; viewedAt: number }[];
}

export const useRecentlyViewed = create<RecentlyViewedState>()(
  persist(
    (set, get) => ({
      items: [],

      addProduct: (product) => {
        set((state) => {
          // Same product can arrive via static slug id AND API UUID — dedupe
          // by SKU (stable across sources), falling back to id.
          const keyOf = (p: Product) => p.sku || p.id;
          const filtered = state.items.filter((i) => keyOf(i.product) !== keyOf(product));
          return {
            items: [{ product, viewedAt: Date.now() }, ...filtered].slice(0, 20),
          };
        });
      },

      getRecent: (limit = 8) => {
        return get().items.slice(0, limit);
      },
    }),
    { name: "modit-recently-viewed" }
  )
);
