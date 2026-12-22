"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Play, Apple, Star, CheckCircle2 } from "lucide-react";
import { ModitLogo } from "@/components/modit-logo";
import { ReferralModal } from "@/components/referral-modal";
import { useIsStandalone, useIsAppInstalled, usePwaInstall, markAppInstalled } from "@/lib/pwa";
import { useAuthReady } from "@/lib/use-auth";
import { openAppSheet } from "@/components/app-install-sheet";

/**
 * Shared site footer (all pages, including home) — 2028 Futuristic Clean Architecture:
 * ambient gradient wash, laser hairline border, airy link columns, app install triggers.
 */
export function SiteFooter({ className = "" }: { className?: string }) {
  const [showReferral, setShowReferral] = useState(false);
  const isApp = useIsStandalone();
  const isInstalled = useIsAppInstalled();
  const { canInstall, install } = usePwaInstall();

  const handleAndroidInstall = async () => {
    if (canInstall) {
      const ok = await install();
      if (ok) markAppInstalled();
    } else {
      openAppSheet("android");
    }
  };

  const handleIosInstall = () => {
    openAppSheet("ios");
  };

  const showAppCta = !isApp && !isInstalled;
  const loggedIn = useAuthReady();

  return (
    <>
      <footer className={`mt-0 pb-[calc(var(--chrome-nav)+24px)] lg:pb-0 border-t border-[#DDD6EE] bg-gradient-to-b from-[#F0ECF9] via-[#F5F2FC] to-[#EDE7F6] relative overflow-hidden ${className}`}>
        {/* Top Gradient Hairline */}
        <div className="h-[2px] w-full" style={{ background: "linear-gradient(90deg, transparent 0%, rgba(124,181,24,0.55) 30%, rgba(255,143,87,0.75) 52%, rgba(0,188,212,0.55) 75%, transparent 100%)" }} />

        <div className="market-container py-5 sm:py-7">
          {/* Row 1 — Horizontal brand + Blinkit/Zepto-style app download strip */}
          <div className="flex flex-col gap-3 pb-5 border-b border-[#DDD6EE]/80 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0">
              <ModitLogo className="h-[34px] sm:h-[38px] w-auto drop-shadow-sm" />
              <p className="mt-1.5 text-caption text-[#6B5B83]">
                Cement, paint, tiles, electricals &amp; steel delivered to your site in 60 mins.
              </p>
            </div>
            {showAppCta && (
              <div
                className="inline-flex flex-wrap sm:flex-nowrap items-center gap-2.5 sm:gap-3 rounded-2xl border border-[#DDD6EE] bg-white px-3 py-2 shadow-[0_2px_10px_rgba(45,27,105,0.06)] transition-all hover:border-[#C9B8E8] w-fit max-w-full hide-in-app install-app-cta"
                data-hide-in-app="true"
              >
                <Image
                  src="/icons/icon-192.png"
                  alt="MODIT App"
                  width={34}
                  height={34}
                  className="h-8 w-8 rounded-lg object-cover ring-1 ring-[#DDD6EE] shrink-0"
                />
                <div className="min-w-0 pr-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-caption font-black leading-none text-[#150726] whitespace-nowrap">Get MODIT App</span>
                    <span className="rounded border border-[#C5E1A5] bg-[#F0F9E8] px-1 py-0.5 text-tiny font-black leading-none text-[#5A8010]">
                      FREE
                    </span>
                  </div>
                  <p className="mt-1 flex items-center gap-1 text-tiny text-[#6B5B83] leading-none whitespace-nowrap">
                    <Star className="h-2.5 w-2.5 fill-[#F8CB46] text-[#F8CB46] shrink-0" />
                    <span className="font-bold text-[#150726]">4.9</span>
                    <span>·</span>
                    <CheckCircle2 className="h-2.5 w-2.5 text-[#7CB518] shrink-0" />
                    <span>GST invoices</span>
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleAndroidInstall}
                    className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#7CB518] px-3 py-1.5 text-caption font-extrabold text-white shadow-xs transition-all hover:bg-[#6A9C14] active:scale-95 cursor-pointer whitespace-nowrap"
                  >
                    <Play className="h-3 w-3 fill-current" /> Android
                  </button>
                  <button
                    type="button"
                    onClick={handleIosInstall}
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#DDD6EE] bg-[#F8F6FC] px-3 py-1.5 text-caption font-extrabold text-[#2D1B69] transition-all hover:border-[#2D1B69]/40 hover:bg-[#F0ECF9] active:scale-95 cursor-pointer whitespace-nowrap"
                  >
                    <Apple className="h-3 w-3 fill-current" /> iPhone
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Row 2 — Horizontal 4-column compact sitemap (Blinkit/Zepto style) */}
          <div className="grid grid-cols-2 min-[520px]:grid-cols-4 gap-x-5 gap-y-4 py-5">
            <div>
              <h4 className="text-micro font-black uppercase tracking-wider text-[#150726]">Shop</h4>
              <ul className="mt-2 space-y-1.5 text-caption text-[#6B5B83]">
                <li><Link href="/products" className="transition-colors hover:text-[#2D1B69]">All Products</Link></li>
                <li><Link href="/rfq" className="transition-colors hover:text-[#2D1B69]">Bulk Quote (RFQ)</Link></li>
                <li><Link href="/calculator" className="transition-colors hover:text-[#2D1B69]">Material Calculator</Link></li>
                <li><Link href="/projects" className="transition-colors hover:text-[#2D1B69]">Projects</Link></li>
              </ul>
            </div>
            <div>
              <h4 className="text-micro font-black uppercase tracking-wider text-[#150726]">Categories</h4>
              <ul className="mt-2 space-y-1.5 text-caption text-[#6B5B83]">
                <li><Link href="/products?category=cement" className="transition-colors hover:text-[#2D1B69]">Cement</Link></li>
                <li><Link href="/products?category=painting" className="transition-colors hover:text-[#2D1B69]">Paints</Link></li>
                <li><Link href="/products?category=lighting" className="transition-colors hover:text-[#2D1B69]">Lighting</Link></li>
                <li><Link href="/products?category=tiling" className="transition-colors hover:text-[#2D1B69]">Tiles</Link></li>
                <li><Link href="/products?category=electrical" className="transition-colors hover:text-[#2D1B69]">Electricals</Link></li>
              </ul>
            </div>
            <div>
              <h4 className="text-micro font-black uppercase tracking-wider text-[#150726]">Account</h4>
              <ul className="mt-2 space-y-1.5 text-caption text-[#6B5B83]">
                <li><Link href="/dashboard" className="transition-colors hover:text-[#2D1B69]">Dashboard</Link></li>
                <li><Link href="/orders" className="transition-colors hover:text-[#2D1B69]">Orders</Link></li>
                <li><Link href="/cart" className="transition-colors hover:text-[#2D1B69]">Cart</Link></li>
                <li><Link href="/wishlist" className="transition-colors hover:text-[#2D1B69]">Wishlist</Link></li>
                <li><Link href="/notifications" className="transition-colors hover:text-[#2D1B69]">Notifications</Link></li>
              </ul>
            </div>
            <div>
              <h4 className="text-micro font-black uppercase tracking-wider text-[#150726]">Support</h4>
              <ul className="mt-2 space-y-1.5 text-caption text-[#6B5B83]">
                {!loggedIn && (
                  <>
                    <li><Link href="/auth" className="transition-colors hover:text-[#2D1B69]">Login</Link></li>
                    <li><Link href="/auth/register" className="transition-colors hover:text-[#2D1B69]">Create account</Link></li>
                  </>
                )}
                <li><Link href="/dashboard/profile" className="transition-colors hover:text-[#2D1B69]">Profile settings</Link></li>
                <li><Link href="/payment/history" className="transition-colors hover:text-[#2D1B69]">Payment history</Link></li>
                <li><button type="button" onClick={() => setShowReferral(true)} className="font-extrabold text-[#5A8010] transition-colors hover:text-[#2D1B69]">Refer &amp; Earn ₹200</button></li>
              </ul>
            </div>
          </div>

          {/* Row 3 — Horizontal legal & copyright strip */}
          <div className="flex flex-col gap-2 border-t border-[#DDD6EE]/80 pt-4 text-micro text-[#9B8CB5] sm:flex-row sm:items-center sm:justify-between">
            <p>&copy; 2026 MODIT. All rights reserved.</p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <Link href="/terms" className="transition-colors hover:text-[#2D1B69]">Terms</Link>
              <Link href="/privacy" className="transition-colors hover:text-[#2D1B69]">Privacy</Link>
              <Link href="/shipping" className="transition-colors hover:text-[#2D1B69]">Shipping</Link>
              <Link href="/returns" className="transition-colors hover:text-[#2D1B69]">Returns</Link>
              <Link href="/contact" className="transition-colors hover:text-[#2D1B69]">Contact</Link>
              <Link href="/supplier/apply" className="font-semibold text-[#6B5B83] transition-colors hover:text-[#2D1B69]">Sell on MODIT</Link>
            </div>
          </div>
        </div>
      </footer>

      <ReferralModal open={showReferral} onClose={() => setShowReferral(false)} />
    </>
  );
}
