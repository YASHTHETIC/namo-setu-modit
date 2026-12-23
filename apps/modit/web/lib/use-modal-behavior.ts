"use client";

import { useEffect, useRef } from "react";

// Module-level lock count so stacked modals (e.g. VariantOptionsModal opened
// from inside CartDrawer) don't prematurely unlock body scroll when the top
// modal closes.
let activeLocks = 0;
let savedOverflow = "";

/**
 * Shared modal behavior: Escape closes, background scroll locks.
 * Apply to every sheet/modal (pincode, search, variants, returns…).
 */
export function useModalBehavior(open: boolean, onClose: () => void) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    if (activeLocks === 0) {
      savedOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    activeLocks += 1;
    return () => {
      document.removeEventListener("keydown", onKey);
      activeLocks = Math.max(0, activeLocks - 1);
      if (activeLocks === 0) {
        document.body.style.overflow = savedOverflow;
      }
    };
  }, [open]);
}
