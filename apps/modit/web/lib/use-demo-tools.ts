"use client";

import { useEffect, useState } from "react";

/**
 * Hydration-safe check for showing developer demo/test shortcuts.
 * Keeps SSR HTML and production domains (e.g. modit.in) completely free of
 * pre-filled demo credentials or quick-fill buttons while preserving local
 * development and E2E testability.
 */
export function useShowDemoTools(): boolean {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_ENABLE_DEMO_TOOLS === "true") {
      setShow(true);
      return;
    }
    const host = window.location.hostname;
    if (host === "localhost" || host === "127.0.0.1" || host.endsWith(".local")) {
      setShow(true);
    }
  }, []);

  return show;
}
