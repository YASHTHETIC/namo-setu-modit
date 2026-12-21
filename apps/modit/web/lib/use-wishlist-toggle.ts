"use client";

import { useEffect, useState } from "react";
import { useWishlistStore } from "@/lib/wishlist-store";
import type { Product } from "@/lib/product-data";

/**
 * Single wishlist-toggle entry point (one pattern for every card).
 * Returns the current state plus a toggle for the given product.
 * Mount-gated: the persisted store rehydrates only on the client, so
 * reporting `wishlisted` before mount caused a hydration mismatch flash.
 */
export function useWishlistToggle(product: Product | null | undefined) {
  const toggleWishlist = useWishlistStore((s) => s.toggleWishlist);
  const isWishlisted = useWishlistStore((s) => s.isWishlisted);
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  const wishlisted = mounted && product ? isWishlisted(product.id) : false;
  const toggle = () => {
    if (product) toggleWishlist(product);
  };
  return { wishlisted, toggle };
}
