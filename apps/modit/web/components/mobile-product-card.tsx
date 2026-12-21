"use client";

import { useState } from "react";
import { ImageGuard } from "@/components/product-thumb";
import Link from "next/link";
import { Star, Clock, Heart, Package } from "lucide-react";
import { useCartStore } from "@/lib/cart-store";
import { useWishlistToggle } from "@/lib/use-wishlist-toggle";
import { usePincode } from "@/lib/pincode-context";
import type { DisplayProduct } from "@/lib/pricing";
import { VariantOptionsModal, optionsLabel } from "@/components/variant-options-modal";
import { useAddToCart } from "@/lib/use-add-to-cart";
import { useMounted } from "@/lib/use-mounted";
import { productLink, formatINR } from "@/lib/utils";

/** Parse "50kg" / "5 kg" / "20 L" into { qty, label } for per-unit pricing. */
function parseUnit(unit: string, fallback: string): { qty: number; label: string } | null {
  const qty = parseFloat(unit);
  if (!Number.isFinite(qty) || qty <= 0) return null;
  const label = unit.replace(/[\d.\s]/g, "") || fallback;
  return { qty, label };
}

function perUnitText(price: number, unit: string, unitCode: string): string | null {
  const parsed = parseUnit(unit, unitCode);
  if (!parsed) return null;
  const val = price / parsed.qty;
  const shown = val >= 100 ? Math.round(val).toString() : (Math.round(val * 10) / 10).toString();
  return `₹${shown}/${parsed.label}`;
}

/**
 * Blinkit-style compact card for the mobile 2-column grid:
 * image, overlapping unit pill + ADD/stepper, options link,
 * per-unit rate, price + MRP, discount line, name, rating,
 * delivery time + stock left.
 */
export function MobileProductCard({ product, eager = false }: { product: DisplayProduct; eager?: boolean }) {
  const stepDown = useCartStore((s) => s.stepDown);
  const items = useCartStore((s) => s.items);
  const { wishlisted, toggle: toggleWishlist } = useWishlistToggle(product);
  const [optionsOpen, setOptionsOpen] = useState(false);

  const optLabel = optionsLabel(product);
  const tryAdd = useAddToCart();
  const { pincode: myPin, serviceable: myAreaOk } = usePincode();
  const blocked = Boolean(myPin) && !myAreaOk;

  const catColorAccent = (() => {
    const m: Record<string, string> = {
      cement: "#7CB518", painting: "#F8CB46", lighting: "#00BCD4", tiling: "#E91E63",
      electrical: "#F8CB46", "hardware-tools": "#607D8B", conduits: "#FF9800",
    };
    return m[(product.categorySlug ?? "cement").toLowerCase()] ?? "#7CB518";
  })();
  const catColor = { accent: catColorAccent };

  const lines = items.filter((i) => i.product.id === product.id);
  const mounted = useMounted();
  const qty = mounted ? lines.reduce((s, i) => s + i.quantity, 0) : 0;
  const stepLine = lines.find((i) => !i.variantId) ?? lines[0];

  const discountPct = product.mrp > product.price ? Math.round(((product.mrp - product.price) / product.mrp) * 100) : 0;
  const unitRate = perUnitText(product.price, product.unit, product.unitCode);
  const stars = Math.max(0, Math.min(5, Math.round(product.rating)));

  return (
    <>
      <div className="group card-3d-inner transform-3d bg-white rounded-xl border border-[#EDE7F6] overflow-hidden flex flex-col h-full shadow-[0_1px_3px_rgba(26,10,51,0.06)] hover:shadow-[0_12px_28px_-6px_rgba(45,27,105,0.18)] hover:-translate-y-1.5 transition-all duration-300 relative">
      {/* 2028 Specular Sheen */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-transparent via-white/30 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500 z-20" />

      {/* Image zone — full animated showcase sized to card */}
      <div
        className="product-image-wrap aspect-square w-full"
        style={{ "--cat-accent": catColor.accent } as React.CSSProperties}
      >
        <div className="product-image-ring" />
        <div className="product-image-enhanced p-2">
          <div className="product-image-glow" />
          <div className="product-image-shine" />
          <Link href={productLink(product)} className="relative block h-full w-full layer-3d-pop">
            {product.images?.[0] ? (
              <ImageGuard
                src={product.images?.[0]}
                alt={product.name}
                fill
                sizes="(max-width: 640px) 46vw, 240px"
                loading={eager ? "eager" : "lazy"}
                quality={85}
                draggable={false}
                className="object-contain p-1.5 card3d-img"
              />
            ) : (
              <div className="product-image-placeholder h-full w-full rounded-xl">
                <Package className="h-12 w-12" style={{ color: catColor.accent, opacity: 0.5 }} />
              </div>
            )}
          </Link>
        </div>
        <div className="product-image-reflection" />
        {discountPct > 0 && (
          <span className="layer-3d-badge absolute top-2 left-2 z-20 inline-flex items-center rounded-md bg-[#047857] px-1.5 py-0.5 text-tiny font-black tracking-tight text-white shadow-xs">
            {discountPct}% OFF
          </span>
        )}
        <button
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggleWishlist(); }}
          className="touch-target absolute top-2 right-2 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 shadow-sm"
          aria-label="Wishlist"
        >
          <Heart className={`h-4 w-4 ${wishlisted ? "fill-[#E91E63] text-[#E91E63]" : "text-[#9B8CB5]"}`} />
        </button>
      </div>

      {/* Info zone — Blinkit layout: ETA, Name, Unit, Bottom Price+ADD Row */}
      <div className="p-2 sm:p-2.5 flex flex-col flex-1 gap-1">
        <div className="flex items-center justify-between gap-1 text-tiny">
          <span className="flex items-center gap-0.5 font-bold text-[#2D1B69] bg-[#F0ECF9] px-1.5 py-0.5 rounded">
            <Clock className="h-2.5 w-2.5 text-[#7CB518]" /> 60 MINS
          </span>
          <div className="flex items-center gap-1.5">
            {product.shades && product.shades.length > 0 && (
              <div className="flex items-center -space-x-1" title={`${product.shades.length} shades available`}>
                {product.shades.slice(0, 3).map((s) => (
                  <span
                    key={s.name}
                    className="h-2.5 w-2.5 rounded-full border border-white shadow-xs inline-block"
                    style={{ backgroundColor: s.code }}
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        <Link href={productLink(product)}>
          <div className="min-h-[32px]">
            <h3 className="text-body-sm font-semibold text-[#150726] leading-tight line-clamp-2 hover:text-[#2D1B69] transition-colors">
              {product.name}
            </h3>
          </div>
        </Link>

        {/* Pack size / Unit selector pill — Blinkit style */}
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 my-0.5">
          {optLabel ? (
            <button
              type="button"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOptionsOpen(true); }}
              className="inline-flex items-center gap-1 text-micro font-bold text-[#2D1B69] hover:text-[#7CB518] bg-[#F7F4FC] hover:bg-[#F0ECF9] px-2 py-0.5 rounded border border-[#EDE7F6] transition-colors cursor-pointer"
            >
              <span>{product.defaultVariant?.label || product.unit}</span>
              <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="text-[#2D1B69]">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>
          ) : (
            <span className="text-micro text-[#6B5B83] truncate">{product.unit}</span>
          )}
          {unitRate && <span className="text-micro text-[#9B8CB5] whitespace-nowrap">({unitRate})</span>}
          {product.stockLevel <= 10 && product.stockLevel > 0 && (
            <span className="text-micro font-bold text-[#E91E63] whitespace-nowrap"> · {product.stockLevel} left</span>
          )}
        </div>

        {/* Bottom row: Full non-truncated price on left, ADD button / Stepper on right */}
        <div className="mt-auto flex items-center justify-between gap-1 pt-1.5 min-w-0 w-full">
          <div className="min-w-0 min-h-[32px] flex flex-col justify-start">
            <span className="text-body-sm min-[390px]:text-body-md font-extrabold text-[#150726] tabular-nums leading-tight whitespace-nowrap">
              {formatINR(product.price)}
            </span>
            {product.mrp > product.price && (
              <span className="text-micro text-[#9B8CB5] line-through tabular-nums leading-tight whitespace-nowrap">
                {formatINR(product.mrp)}
              </span>
            )}
          </div>

          <div className="flex-shrink-0">
            {qty === 0 ? (
              <button
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (blocked) return;
                  if (optLabel) {
                    setOptionsOpen(true);
                  } else {
                    const added = tryAdd(product);
                    if (!added) setOptionsOpen(true);
                  }
                }}
                disabled={blocked}
                className="btn-shine btn-add-enhanced rounded-lg bg-white px-2.5 min-[390px]:px-3 py-1 text-caption font-black text-[#2D7B2D] shadow-xs border border-[#2D7B2D]/50 hover:bg-[#2D7B2D] hover:text-white active:scale-95 transition-all disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                {blocked ? "N/A" : "ADD"}
              </button>
            ) : (
              <div className="flex items-center rounded-lg bg-[#2D7B2D] text-white shadow-xs overflow-hidden">
                <button
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    stepDown(product.id, stepLine?.variantId, stepLine?.shade);
                  }}
                  className="px-1.5 min-[390px]:px-2 py-1 text-caption font-black leading-none hover:bg-black/10 active:scale-95"
                  aria-label="Decrease"
                >
                  −
                </button>
                <button
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (optLabel) setOptionsOpen(true);
                  }}
                  className="px-1 min-[390px]:px-1.5 text-caption font-black tabular-nums min-w-[14px] text-center hover:underline"
                  title={optLabel ? "Choose Options / Colours" : undefined}
                >
                  {qty}
                </button>
                <button
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (blocked) return;
                    if (optLabel) {
                      setOptionsOpen(true);
                    } else {
                      const added = tryAdd(product, 1, stepLine?.variantId, stepLine?.shade);
                      if (!added) setOptionsOpen(true);
                    }
                  }}
                  className="px-1.5 min-[390px]:px-2 py-1 text-caption font-black leading-none hover:bg-black/10 active:scale-95"
                  aria-label="Increase"
                >
                  +
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>

    <VariantOptionsModal
      open={optionsOpen}
      onClose={() => setOptionsOpen(false)}
      product={product}
    />
  </>
  );
}
