"use client";

import { useSyncExternalStore } from "react";

/**
 * False during SSR + hydration, true after mount.
 * Gate any UI derived from persisted/localStorage stores (cart qty,
 * wishlist, compare) behind this so server HTML and first client render
 * agree — otherwise React hydration mismatches and the tree flashes.
 *
 * Implemented with useSyncExternalStore (React 19 recommended pattern):
 * getServerSnapshot is false, so hydration matches server HTML, then
 * React re-renders with the client snapshot (true) right after hydration
 * without an effect-driven cascading render.
 */
const emptySubscribe = () => () => {};

export function useMounted(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
}
