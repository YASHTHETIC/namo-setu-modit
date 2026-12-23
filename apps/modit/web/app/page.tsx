import type { Metadata } from "next";

import HomeClient from "@/components/home-client";

// ISR: homepage rails re-render at most once a minute instead of full SSR
// per hit (~1s TTFB on the VPS). PDP/prices stay dynamic (instant edits);
// home merchandising lag ≤60s is the right trade for repeat-visit speed.
export const revalidate = 60;

// Homepage metadata lives here (server component) because the page tree is a
// client component: "/" is the money URL and must carry an explicit canonical
// (root layout deliberately does not set one — it would leak onto every page).
export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default function Page() {
  return <HomeClient />;
}
