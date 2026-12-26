"use client";

import { useEffect, useRef, type RefObject } from "react";

// Module-level lock count so stacked modals (e.g. VariantOptionsModal opened
// from inside CartDrawer) don't prematurely unlock body scroll when the top
// modal closes.
let activeLocks = 0;
let savedOverflow = "";

// Focus-trap stack: when modals stack (variant sheet over cart drawer), only
// the topmost container traps Tab; closing it hands the trap back below.
const trapStack: HTMLElement[] = [];

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[href],[tabindex]:not([tabindex="-1"])';

function focusableIn(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
}

/**
 * Shared modal behavior: Escape closes, background scroll locks, and focus
 * returns to the element that opened the modal when it closes.
 *
 * Pass a container ref to also move focus inside on open and trap Tab
 * within the modal (keyboard/screen-reader correct dialog behavior).
 * Without a ref, behavior is Escape + lock + focus-restore only.
 */
export function useModalBehavior<T extends HTMLElement>(
  open: boolean,
  onClose: () => void,
  containerRef?: RefObject<T | null>
) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const refRef = useRef(containerRef);
  refRef.current = containerRef;

  // Capture the opener during the render where `open` flips to true. Render
  // runs before commit/autofocus moves focus, so activeElement here is still
  // the element the user activated — unlike effect-time reads, which race
  // autoFocus inside the modal.
  const prevOpenRef = useRef(false);
  const openerRef = useRef<HTMLElement | null>(null);
  if (!prevOpenRef.current && open) {
    const a = typeof document !== "undefined" ? document.activeElement : null;
    if (a instanceof HTMLElement && a !== document.body) {
      openerRef.current = a;
    }
  }
  prevOpenRef.current = open;

  useEffect(() => {
    if (!open) return;
    const container = refRef.current?.current ?? null;

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab" || !container) return;
      // Only the topmost stacked modal traps.
      if (trapStack[trapStack.length - 1] !== container) return;
      const items = focusableIn(container);
      if (!items.length) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey) {
        if (active === first || !container.contains(active)) {
          e.preventDefault();
          last.focus({ preventScroll: true });
        }
      } else if (active === last || !container.contains(active)) {
        e.preventDefault();
        first.focus({ preventScroll: true });
      }
    };
    document.addEventListener("keydown", onKey);

    if (activeLocks === 0) {
      savedOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    activeLocks += 1;

    if (container) {
      trapStack.push(container);
      // Move focus inside on open — unless the component already autofocused
      // something inside (e.g. pincode/search inputs), which wins.
      if (!container.contains(document.activeElement)) {
        const items = focusableIn(container);
        if (items.length > 0) {
          items[0].focus({ preventScroll: true });
        } else {
          if (!container.hasAttribute("tabindex")) container.tabIndex = -1;
          container.focus({ preventScroll: true });
        }
      }
    }

    return () => {
      document.removeEventListener("keydown", onKey);
      activeLocks = Math.max(0, activeLocks - 1);
      if (activeLocks === 0) {
        document.body.style.overflow = savedOverflow;
      }
      if (container) {
        const idx = trapStack.lastIndexOf(container);
        if (idx >= 0) trapStack.splice(idx, 1);
      }
      // Keyboard continuity: return focus to the opener (still in the DOM).
      const opener = openerRef.current;
      openerRef.current = null;
      if (opener?.isConnected) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [open]);
}
