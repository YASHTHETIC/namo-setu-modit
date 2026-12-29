"use client";

import { useEffect, useState } from "react";

/**
 * Demo/test shortcuts visibility (owner directive 2026-12-29: restore the
 * pre-hardening demo experience so the team can log in and place orders
 * easily). Shown by default after mount; hide for a public launch build
 * with NEXT_PUBLIC_ENABLE_DEMO_TOOLS=false.
 *
 * NOTE: demo credentials are public once shown (demo@modit.in is a seeded
 * test account). The backend demo-OTP shortcut additionally requires the
 * server-side ENABLE_DEMO_LOGIN=true opt-in (backend Settings), so the
 * frontend alone cannot enable it.
 */
export function useShowDemoTools(): boolean {
  const [show, setShow] = useState(false);

  useEffect(() => {
    setShow(process.env.NEXT_PUBLIC_ENABLE_DEMO_TOOLS !== "false");
  }, []);

  return show;
}
