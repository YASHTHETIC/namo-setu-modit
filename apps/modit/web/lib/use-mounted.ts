"use client";

import { useEffect, useState } from "react";

/**
 * False during SSR + first client render, true after mount.
 * Gate any UI derived from persisted/localStorage stores (cart qty,
 * wishlist, compare) behind this so server HTML and first client render
 * agree — otherwise React hydration mismatches and the tree flashes.
 */
export function useMounted(): boolean {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  return mounted;
}
