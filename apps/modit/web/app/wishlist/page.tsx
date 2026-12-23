"use client";

import Image from "next/image";
import { thumbUrl } from "@/components/product-thumb";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@foundation/ui";
import {
  ArrowLeft,
  Heart,
  ShoppingCart,
  Trash2,
  Package,
  Truck,
  Star,
  CheckCircle,
  Building2,
} from "lucide-react";
import { useWishlistStore } from "@/lib/wishlist-store";
import { useCartStore } from "@/lib/cart-store";
import { useAddToCart } from "@/lib/use-add-to-cart";
import { VariantOptionsModal } from "@/components/variant-options-modal";
import { useDisplayProducts } from "@/lib/pricing";
import { formatINR, productLink } from "@/lib/utils";

import { MobileProductCard } from "@/components/mobile-product-card";
import { useState } from "react";

export default function WishlistPage() {
  const rawItems = useWishlistStore((s) => s.items);
  const items = useDisplayProducts(rawItems as import("@/lib/product-data").Product[]);
  const removeWishlist = useWishlistStore((s) => s.removeWishlist);
  const clearWishlist = useWishlistStore((s) => s.clearWishlist);
  const addItem = useCartStore((s) => s.addItem);
  const tryAdd = useAddToCart();
  const router = useRouter();
  const toast = useToast();
  const [addedId, setAddedId] = useState<string | null>(null);
  const [optionsFor, setOptionsFor] = useState<(typeof items)[number] | null>(null);

  const handleAddToCart = (product: (typeof items)[0]) => {
    if (!product.inStock || product.stockLevel <= 0) {
      toast.error("Out of stock", `${product.name} is currently unavailable.`);
      return;
    }
    if (!tryAdd(product)) {
      setOptionsFor(product);
      return;
    }
    setAddedId(product.id);
    setTimeout(() => setAddedId(null), 1500);
  };

  const handleBuyNow = (product: (typeof items)[0]) => {
    if (!product.inStock || product.stockLevel <= 0) {
      toast.error("Out of stock", `${product.name} is currently unavailable.`);
      return;
    }
    if (!tryAdd(product)) {
      setOptionsFor(product);
      return;
    }
    router.push("/cart");
  };

  const inStockCount = items.filter((p) => p.inStock && p.stockLevel > 0).length;

  if (items.length === 0) {
    return (
      <div className="fx-page mx-auto max-w-[1400px] py-20 text-center px-4">
        <div className="mx-auto mb-6 h-20 w-20 rounded-full bg-[#F0ECF9] flex items-center justify-center">
          <Heart className="h-10 w-10 text-[#E91E63]" />
        </div>
        <h2 className="text-title-md font-bold text-[#150726]">Your wishlist is empty</h2>
        <p className="mt-2 text-body-sm text-[#9B8CB5] max-w-xs mx-auto">Save products you love for later. Tap the heart icon on any product to add it here.</p>
        <Link
          href="/products"
          className="btn-shine mt-5 inline-flex items-center gap-2 h-11 px-6 rounded-xl bg-[#2D1B69] text-white text-body-sm font-bold hover:bg-[#150726] transition-all hover:scale-[1.02] active:scale-[0.98] shadow-lg shadow-purple-500/20"
        >
          <ArrowLeft className="h-4 w-4" /> Browse Products
        </Link>
      </div>
    );
  }

  return (
    <div className="fx-page mx-auto max-w-[1400px] px-4 py-4 sm:px-6">
      {/* Breadcrumb */}
      <div className="mb-4 flex items-center gap-2 text-xs text-[#9B8CB5]">
        <Link href="/" className="hover:text-[#2D1B69]">Home</Link>
        <span>/</span>
        <span className="font-medium text-[#150726]">Wishlist</span>
      </div>

      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-[#150726]">My Wishlist</h1>
          <p className="text-sm text-[#9B8CB5] mt-1">{items.length} item{items.length !== 1 ? "s" : ""} saved</p>
        </div>
        {items.length > 1 && (
          <button
            onClick={clearWishlist}
            className="text-sm font-medium text-[#E91E63] hover:underline flex items-center gap-1.5"
          >
            <Trash2 className="h-4 w-4" /> Clear All
          </button>
        )}
      </div>

      {items.length > 0 && (
        <button
          type="button"
          disabled={inStockCount === 0}
          onClick={() => {
            const buyable = items.filter((p) => p.inStock && p.stockLevel > 0);
            if (buyable.length === 0) {
              toast.error("Out of stock", "No wishlisted items are currently in stock.");
              return;
            }
            let added = 0;
            let needsOptions = 0;
            buyable.forEach((p) => {
              if (tryAdd(p)) {
                added += 1;
              } else {
                addItem(p);
                needsOptions += 1;
              }
            });
            toast.success(
              "Added to cart",
              needsOptions > 0
                ? `${added + needsOptions} item(s) moved to cart — confirm shades/sizes in cart if needed.`
                : buyable.length === items.length
                ? `${buyable.length} item${buyable.length === 1 ? "" : "s"} moved to cart.`
                : `${buyable.length} of ${items.length} in-stock items moved to cart.`
            );
            router.push("/cart");
          }}
          className="btn-shine mb-6 inline-flex items-center gap-2 h-11 px-6 rounded-xl bg-[#7CB518] text-white text-body-sm font-bold hover:bg-[#6A9C14] disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-lg shadow-green-500/25"
        >
          <ShoppingCart className="h-4 w-4" /> {inStockCount === 0 ? "All items out of stock" : "Add all to cart"}
        </button>
      )}

      {/* Mobile: Blinkit-style compact 2-column grid */}
      <div className="product-grid grid grid-cols-2 min-[500px]:grid-cols-3 gap-2 sm:hidden">
        {items.map((product) => (
          <MobileProductCard key={product.id} product={product} />
        ))}
      </div>

      <div className="product-grid hidden gap-3 sm:grid sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
        {items.map((product) => (
          <div
            key={product.id}
            className="group rounded-xl border border-[#DDD6EE] bg-white transition-all hover:-translate-y-0.5 hover:shadow-lg overflow-hidden flex flex-col"
          >
            {/* Image */}
            <div className="product-image-wrap aspect-[5/4] w-full">
              <div className="product-image-ring" />
              <div className="product-image-enhanced p-2">
                <div className="product-image-glow" />
                <div className="product-image-shine" />
                <Link href={productLink(product)} className="relative block h-full w-full z-10">
                  {product.images[0] ? (
                    <Image
                      src={thumbUrl(product.images[0])}
                      alt={product.name}
                      fill
                      sizes="(max-width: 500px) 46vw, (max-width: 768px) 31vw, 20vw"
                      quality={75}
                      loading="lazy"
                      decoding="async"
                      draggable={false}
                      className="object-contain p-2"
                    />
                  ) : (
                    <div className="product-image-placeholder h-full w-full rounded-xl">
                      <Package className="h-16 w-16 text-[#2D1B69]/30" />
                    </div>
                  )}
                </Link>
              </div>
              <div className="product-image-reflection" />
              {product.discount > 0 && (
                <span className="absolute top-2 left-2 z-20 inline-flex items-center rounded-md bg-[#047857] px-1.5 py-0.5 text-tiny font-black tracking-tight text-white shadow-xs">
                  {product.discount}% OFF
                </span>
              )}
              <button
                onClick={() => removeWishlist(product.id)}
                className="absolute top-2 right-2 z-20 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 shadow-sm transition-all hover:bg-white hover:scale-110"
                title="Remove from Wishlist"
              >
                <Heart className="h-4 w-4 fill-red-500 text-red-500" />
              </button>
              {product.seller.isVerified && (
                <span className="absolute bottom-2 left-2 z-20 rounded-lg bg-[#7CB518]/10 px-2 py-0.5 text-tiny font-bold text-[#7CB518]">
                  <CheckCircle className="mr-0.5 inline h-2.5 w-2.5" /> Verified
                </span>
              )}
            </div>

            {/* Info */}
            <div className="p-4">
              {product.brand && (
                <p className="text-tiny font-semibold uppercase tracking-wider text-[#2D1B69]">{product.brand}</p>
              )}
              <Link href={productLink(product)}>
                <h3 className="mt-1 text-sm font-bold text-[#150726] line-clamp-2 leading-tight hover:text-[#2D1B69] transition-colors">
                  {product.name}
                </h3>
              </Link>

              <div className="mt-2 flex items-center gap-2">
                <div className="flex items-center gap-0.5 rounded bg-[#2D1B69]/10 px-1.5 py-0.5">
                  <span className="text-xs font-bold text-[#2D1B69]">{product.rating}</span>
                  <Star className="h-2.5 w-2.5 fill-[#2D1B69] text-[#2D1B69]" />
                </div>
                <span className="text-tiny text-[#9B8CB5]">({product.reviewCount.toLocaleString("en-IN")})</span>
              </div>

              <div className="mt-3">
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="text-xl font-extrabold text-[#150726] tabular-nums whitespace-nowrap">
                    {formatINR(product.price)}
                  </span>
                  {product.mrp > product.price && (
                    <span className="text-xs text-[#9B8CB5] line-through tabular-nums whitespace-nowrap">
                      {formatINR(product.mrp)}
                    </span>
                  )}
                </div>
                {product.bulkLabel && (
                  <p className="mt-1 text-tiny font-medium text-emerald-600">{product.bulkLabel}</p>
                )}
              </div>

              <div className="mt-2 flex items-center gap-1.5 text-micro text-[#9B8CB5]">
                <Truck className="h-3 w-3" />
                <span className="font-medium text-[#7CB518]">Free delivery</span>
                <span>· {product.deliveryDays} day{product.deliveryDays > 1 ? "s" : ""}</span>
              </div>

              <p className="mt-1.5 text-tiny text-[#9B8CB5] flex items-center gap-1">
                <Building2 className="h-3 w-3" /> {product.seller.name}
                {product.seller.isVerified && (
                  <span className="ml-1 inline-flex items-center gap-0.5 text-[#7CB518] font-semibold">
                    <CheckCircle className="h-2.5 w-2.5" /> Verified
                  </span>
                )}
              </p>

              <div className="flex gap-2 mt-3">
                <button
                  type="button"
                  disabled={!product.inStock || product.stockLevel <= 0}
                  onClick={() => handleAddToCart(product)}
                  className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg py-2 text-micro font-semibold transition-all ${
                    !product.inStock || product.stockLevel <= 0
                      ? "bg-[#F0ECF9] text-[#9B8CB5] cursor-not-allowed"
                      : addedId === product.id
                      ? "bg-[#7CB518] text-white"
                      : "bg-[#2D1B69] text-white hover:bg-[#1E1245]"
                  }`}
                >
                  {!product.inStock || product.stockLevel <= 0 ? (
                    "Out of Stock"
                  ) : addedId === product.id ? (
                    <>✓ Added</>
                  ) : (
                    <>
                      <ShoppingCart className="h-3.5 w-3.5" /> Add to Cart
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={!product.inStock || product.stockLevel <= 0}
                  onClick={() => handleBuyNow(product)}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-lg py-2 text-micro font-semibold border border-[#DDD6EE] text-[#150726] hover:bg-[#F8F6FC] disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                >
                  Buy Now
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {optionsFor && (
        <VariantOptionsModal
          open={Boolean(optionsFor)}
          onClose={() => setOptionsFor(null)}
          product={optionsFor}
        />
      )}
    </div>
  );
}
