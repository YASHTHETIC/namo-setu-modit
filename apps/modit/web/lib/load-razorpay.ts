"use client";

/**
 * Loads Razorpay checkout.js ON DEMAND (only when a user actually pays).
 * Previously the script was tagged in the root layout with lazyOnload, so
 * it downloaded and executed on every page — injecting third-party console
 * warnings into unrelated screens and slowing first paint.
 */
let pending: Promise<boolean> | null = null;

export function loadRazorpay(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if ((window as unknown as { Razorpay?: unknown }).Razorpay) return Promise.resolve(true);
  if (!pending) {
    pending = new Promise((resolve) => {
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => {
        pending = null;
        resolve(false);
      };
      document.body.appendChild(script);
    });
  }
  return pending;
}
