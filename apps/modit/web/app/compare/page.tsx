"use client";

import { useState } from "react";
import { ImageGuard } from "@/components/product-thumb";
import Link from "next/link";
import { ArrowLeft, X, Star, Truck, Shield, Package, Trash2 } from "lucide-react";
import { useComparisonStore } from "@/lib/comparison-store";
import { useAddToCart } from "@/lib/use-add-to-cart";
import { useDisplayProducts, resolveProduct, type DisplayProduct } from "@/lib/pricing";
import { VariantOptionsModal } from "@/components/variant-options-modal";
import { useToast } from "@foundation/ui";
import { formatINR, productLink } from "@/lib/utils";

export default function ComparePage() {
  const { items: rawItems, removeFromCompare, clearCompare } = useComparisonStore();
  const items = useDisplayProducts(rawItems as import("@/lib/product-data").Product[]);
  const tryAdd = useAddToCart();
  const toast = useToast();
  const [optionProduct, setOptionProduct] = useState<DisplayProduct | null>(null);

  if (items.length === 0) {
    return (
      <div className="fx-page min-h-screen bg-[#F8F6FC]">
        <header className="sticky top-0 z-header bg-[#150726]/95 backdrop-blur-md border-b border-white/5">
          <div className="max-w-[1440px] mx-auto flex items-center gap-3 px-4 py-3">
            <Link href="/products" aria-label="Back to products" className="text-white/70 hover:text-white transition-colors"><ArrowLeft className="h-5 w-5" /></Link>
            <h1 className="text-body-lg font-bold text-white">Compare Products</h1>
          </div>
        </header>
        <div className="mx-auto max-w-[600px] py-20 text-center px-4">
          <Package className="h-16 w-16 text-[#9B8CB5]/30 mx-auto mb-4" />
          <h2 className="text-title-md font-bold text-[#150726]">No products to compare</h2>
          <p className="text-body-sm text-[#9B8CB5] mt-2">Add products from the catalog to compare them side by side.</p>
          <Link href="/products" className="mt-4 inline-flex items-center gap-2 bg-[#7CB518] text-white text-body-sm font-bold px-6 py-2.5 rounded-full hover:bg-[#6A9C14] transition-all">
            Browse Products
          </Link>
        </div>
      </div>
    );
  }

  const allSpecKeys = Array.from(new Set(items.flatMap((p) => Object.keys(p.specifications))));

  return (
    <div className="fx-page min-h-screen bg-[#F8F6FC]">
      <header className="sticky top-0 z-header bg-[#150726]/95 backdrop-blur-md border-b border-white/5">
        <div className="max-w-[1440px] mx-auto flex items-center gap-3 px-4 py-3">
          <Link href="/products" aria-label="Back to products" className="text-white/70 hover:text-white transition-colors"><ArrowLeft className="h-5 w-5" /></Link>
          <h1 className="text-body-lg font-bold text-white flex-1">Compare ({items.length})</h1>
          <button onClick={clearCompare} className="text-micro font-bold text-[#E91E63] hover:text-white transition-colors">Clear All</button>
        </div>
      </header>

      <div className="mx-auto max-w-[1200px] py-4 px-4 sm:px-6 overflow-x-auto">
        <div className="min-w-[600px]">
          {/* Product headers */}
          <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${items.length}, 1fr)` }}>
            {items.map((product) => {
              const oos = !product.inStock || product.stockLevel <= 0;
              return (
                <div key={product.id} className="card-2028 card-3d-inner transform-3d specular-sheen bg-white rounded-2xl border border-[#DDD6EE] p-4 relative shadow-sm hover:shadow-md transition-all">
                  <button
                    type="button"
                    aria-label={`Remove ${product.name} from compare`}
                    onClick={() => removeFromCompare(product.id)}
                    className="absolute top-2 right-2 z-10 p-1 rounded-full bg-[#F0ECF9] text-[#9B8CB5] hover:bg-[#FCE4EC] hover:text-[#AD1457] transition-all cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                  <Link href={productLink(product)} className="layer-3d-pop relative block w-full aspect-square overflow-hidden rounded-xl bg-[#F8F6FC] border border-[#DDD6EE]/50 shadow-inner">
                    <ImageGuard src={product.images?.[0]} alt={product.name} fill sizes="(max-width: 640px) 50vw, 300px" quality={85} draggable={false} className="object-contain" />
                  </Link>
                  <p className="text-tiny font-bold text-[#7CB518] uppercase mt-2">{product.brand}</p>
                  <Link href={productLink(product)} className="block text-caption font-semibold text-[#150726] hover:text-[#2D1B69] line-clamp-2 mt-0.5">
                    {product.name}
                  </Link>
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 mt-2">
                    <span className="text-body-lg font-extrabold text-[#2D1B69] tabular-nums whitespace-nowrap">{formatINR(product.price)}</span>
                    {product.mrp > product.price && <span className="text-micro text-[#9B8CB5] line-through tabular-nums whitespace-nowrap">{formatINR(product.mrp)}</span>}
                  </div>
                  {product.mrp > product.price ? (
                    <p className="text-micro font-bold text-[#7CB518] mt-0.5">
                      Save ₹{(product.mrp - product.price).toLocaleString("en-IN")} ({Math.round(((product.mrp - product.price) / product.mrp) * 100)}%)
                    </p>
                  ) : (
                    <p className="text-micro mt-0.5 invisible" aria-hidden="true">.</p>
                  )}
                  <button
                    type="button"
                    disabled={oos}
                    onClick={() => {
                      const resolved = resolveProduct(product);
                      if (tryAdd(resolved)) {
                        toast.success("Added to cart", resolved.name);
                      } else {
                        setOptionProduct(resolved);
                      }
                    }}
                    className={
                      oos
                        ? "mt-3 w-full py-2.5 rounded-xl bg-[#F0ECF9] text-[#9B8CB5] text-micro font-black cursor-not-allowed"
                        : "btn-shine specular-sheen mt-3 w-full py-2.5 rounded-xl bg-gradient-to-r from-[#7CB518] to-[#5A8010] text-white text-micro font-black hover:scale-102 active:scale-98 transition-all shadow-cyber-green border border-[#7CB518]/30 cursor-pointer"
                    }
                  >
                    {oos ? "Out of Stock" : "Add to Cart"}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Comparison table */}
          <div className="mt-4 bg-white rounded-2xl border border-[#DDD6EE] overflow-hidden">
            <div className="p-4 border-b border-[#F0ECF9]">
              <h3 className="text-body-sm font-bold text-[#150726]">Specifications</h3>
            </div>

            {/* Rating row */}
            <div className="grid items-center border-b border-[#F0ECF9]" style={{ gridTemplateColumns: `160px repeat(${items.length}, 1fr)` }}>
              <div className="px-4 py-3 text-micro font-bold text-[#9B8CB5] uppercase">Rating</div>
              {items.map((p) => (
                <div key={p.id} className="px-4 py-3 flex items-center gap-1">
                  <Star className="h-3.5 w-3.5 fill-[#FF9800] text-[#FF9800]" />
                  <span className="text-caption font-bold text-[#150726]">{p.rating}</span>
                  <span className="text-tiny text-[#9B8CB5]">({p.reviewCount.toLocaleString("en-IN")})</span>
                </div>
              ))}
            </div>

            {/* Category row */}
            <div className="grid items-center border-b border-[#F0ECF9]" style={{ gridTemplateColumns: `160px repeat(${items.length}, 1fr)` }}>
              <div className="px-4 py-3 text-micro font-bold text-[#9B8CB5] uppercase">Category</div>
              {items.map((p) => (
                <div key={p.id} className="px-4 py-3 text-caption text-[#150726]">{p.category}</div>
              ))}
            </div>

            {/* Unit row */}
            <div className="grid items-center border-b border-[#F0ECF9]" style={{ gridTemplateColumns: `160px repeat(${items.length}, 1fr)` }}>
              <div className="px-4 py-3 text-micro font-bold text-[#9B8CB5] uppercase">Unit</div>
              {items.map((p) => (
                <div key={p.id} className="px-4 py-3 text-caption text-[#150726]">{p.unit}</div>
              ))}
            </div>

            {/* Delivery */}
            <div className="grid items-center border-b border-[#F0ECF9]" style={{ gridTemplateColumns: `160px repeat(${items.length}, 1fr)` }}>
              <div className="px-4 py-3 text-micro font-bold text-[#9B8CB5] uppercase flex items-center gap-1"><Truck className="h-3 w-3" /> Delivery</div>
              {items.map((p) => (
                <div key={p.id} className="px-4 py-3">
                  <span className={`text-caption font-semibold ${p.freeDelivery ? "text-[#7CB518]" : "text-[#150726]"}`}>
                    {p.freeDelivery ? "FREE" : `${p.deliveryDays} days`}
                  </span>
                </div>
              ))}
            </div>

            {/* GST */}
            <div className="grid items-center border-b border-[#F0ECF9]" style={{ gridTemplateColumns: `160px repeat(${items.length}, 1fr)` }}>
              <div className="px-4 py-3 text-micro font-bold text-[#9B8CB5] uppercase">GST Rate</div>
              {items.map((p) => (
                <div key={p.id} className="px-4 py-3 text-caption text-[#150726]">{p.gstRate}%</div>
              ))}
            </div>

            {/* Bulk */}
            <div className="grid items-center border-b border-[#F0ECF9]" style={{ gridTemplateColumns: `160px repeat(${items.length}, 1fr)` }}>
              <div className="px-4 py-3 text-micro font-bold text-[#9B8CB5] uppercase flex items-center gap-1"><Package className="h-3 w-3" /> Bulk Price</div>
              {items.map((p) => (
                <div key={p.id} className="px-4 py-3 text-caption">
                  {p.bulkPrice ? <span className="font-bold text-[#FF9800]">₹{p.bulkPrice.toLocaleString("en-IN")} ({p.bulkMinQty}+)</span> : <span className="text-[#9B8CB5]">—</span>}
                </div>
              ))}
            </div>

            {/* Specs */}
            {allSpecKeys.map((key) => (
              <div key={key} className="grid items-center border-b border-[#F0ECF9]" style={{ gridTemplateColumns: `160px repeat(${items.length}, 1fr)` }}>
                <div className="px-4 py-3 text-micro font-bold text-[#9B8CB5] uppercase">{key}</div>
                {items.map((p) => (
                  <div key={p.id} className="px-4 py-3 text-caption text-[#150726]">{p.specifications[key] || "—"}</div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
      {optionProduct && (
        <VariantOptionsModal
          open={Boolean(optionProduct)}
          onClose={() => setOptionProduct(null)}
          product={optionProduct}
        />
      )}
    </div>
  );
}
