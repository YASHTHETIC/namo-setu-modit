"use client";

import { useEffect, useState } from "react";
import { ImageGuard } from "@/components/product-thumb";
import { ProductThumb } from "@/components/product-thumb";
import Link from "next/link";
import {
  ArrowLeft,
  Trash2,
  ShoppingCart,
  Heart,
  Tag,
  Truck,
  Shield,
  Package,
  Clock,
  Minus,
  Plus,
  Check,
  Sparkles,
  MessageCircle,
} from "lucide-react";
import { useCartStore, getBulkUnitPrice, isBulkApplied, getLiveUnitPrice, type SavedItem } from "@/lib/cart-store";
import { useHideOnScroll } from "@/lib/use-hide-on-scroll";
import { useCouponStore } from "@/lib/coupon-store";
import { computeBill } from "@/lib/bill";
import { useServerCoupons } from "@/lib/modit-api";
import { resolveProduct, isPaintProduct, type DisplayProduct } from "@/lib/pricing";
import { formatINR, productLink } from "@/lib/utils";
import { Reveal } from "@/components/reveal";
import { VariantOptionsModal } from "@/components/variant-options-modal";
import { SwipeRow } from "@/components/swipe-row";
import { buildCartShareText, buildWhatsAppShareUrl } from "@/lib/share-cart";

function SavedItemsSection({
  savedItems,
  onMoveToCart,
  onRemoveSaved,
}: {
  savedItems: SavedItem[];
  onMoveToCart: (productId: string, variantId?: string, shade?: string) => void;
  onRemoveSaved: (productId: string, variantId?: string, shade?: string) => void;
}) {
  if (savedItems.length === 0) return null;
  return (
    <div className="mt-8 text-left">
      <h3 className="text-body-md font-bold text-[#150726] mb-3">Saved for Later ({savedItems.length})</h3>
      <div className="space-y-2.5">
        {savedItems.map((s) => {
          const resolved = resolveProduct(s.product);
          const v = s.variantId ? resolved.variants?.find((x) => x.id === s.variantId) : null;
          const displayPrice = s.unitPrice ?? v?.price ?? resolved.price;
          return (
            <div
              key={`${s.product.id}:${s.variantId || "default"}:${s.shade || "default"}`}
              className="card-2028 flex items-center gap-3 rounded-2xl border border-[#DDD6EE] bg-white p-3 shadow-xs"
            >
              <Link
                href={productLink(s.product)}
                className="product-thumb-blend h-14 w-14 rounded-xl bg-[#F0ECF9] overflow-hidden p-1 flex-shrink-0 flex items-center justify-center"
              >
                <ImageGuard src={s.product.images?.[0]} alt={s.product.name} width={56} height={56} className="h-full w-full object-contain" />
              </Link>
              <div className="flex-1 min-w-0">
                <Link href={productLink(s.product)} className="block text-caption font-semibold text-[#150726] hover:text-[#2D1B69] truncate">
                  {s.product.name}
                </Link>
                <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                  <p className="text-body-md font-bold text-[#150726] tabular-nums">₹{displayPrice.toLocaleString("en-IN")}</p>
                  {v && (
                    <span className="rounded-full bg-[#F0ECF9] px-2 py-0.5 text-tiny font-bold text-[#2D1B69]">
                      {v.label}
                    </span>
                  )}
                  {s.shade && (
                    <span className="rounded-full bg-[#F0ECF9] px-2 py-0.5 text-tiny font-bold text-[#2D1B69]">
                      {s.shade}
                    </span>
                  )}
                  {(s.quantity ?? 1) > 1 && (
                    <span className="text-tiny font-semibold text-[#5C4A7A]">× {s.quantity}</span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onMoveToCart(s.product.id, s.variantId ?? "", s.shade ?? "")}
                className="text-caption font-bold text-[#5A8010] hover:underline shrink-0"
              >
                Move to Cart
              </button>
              <button
                type="button"
                onClick={() => onRemoveSaved(s.product.id, s.variantId ?? "", s.shade ?? "")}
                className="text-micro font-medium text-[#E91E63] hover:underline shrink-0"
              >
                Remove
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function CartPage() {
  const [fixShadeProduct, setFixShadeProduct] = useState<DisplayProduct | null>(null);
  const items = useCartStore((s) => s.items);
  const savedItems = useCartStore((s) => s.savedItems);
  const removeItem = useCartStore((s) => s.removeItem);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const saveForLater = useCartStore((s) => s.saveForLater);
  const moveToCart = useCartStore((s) => s.moveToCart);
  const removeSaved = useCartStore((s) => s.removeSaved);
  const getCartTotal = useCartStore((s) => s.getCartTotal);
  const getCartMRP = useCartStore((s) => s.getCartMRP);
  const getCartDiscount = useCartStore((s) => s.getCartDiscount);
  const getBulkSavings = useCartStore((s) => s.getBulkSavings);
  const clearCart = useCartStore((s) => s.clearCart);

  const [couponCode, setCouponCode] = useState("");
  const headerHidden = useHideOnScroll(140);
  const appliedCoupon = useCouponStore((s) => s.appliedCoupon);
  const couponError = useCouponStore((s) => s.couponError);
  const applyCoupon = useCouponStore((s) => s.applyCoupon);
  const removeCoupon = useCouponStore((s) => s.removeCoupon);

  // Coupons come from the server (same rows checkout validates) — hydrate
  // on load; local defaults only cover offline.
  const serverCoupons = useServerCoupons();
  useEffect(() => {
    if (serverCoupons.data && (serverCoupons.data as unknown[]).length) {
      useCouponStore.getState().hydrateFromServer(serverCoupons.data as unknown as Array<Record<string, unknown>>);
    }
  }, [serverCoupons.data]);

  const cartCategorySlugs = items.map((i) => i.product.category).filter(Boolean);
  const handleApplyCoupon = () => {
    applyCoupon(couponCode.trim(), getCartTotal(), cartCategorySlugs);
  };

  // Shared bill math (mirrors the server: FREESHIP zeroes delivery, etc.)
  // — keep this instead of re-deriving totals from the raw cart store.
  const bill = computeBill();
  const couponDiscount = bill.couponDiscount;
  const couponApplied = Boolean(appliedCoupon);
  // True coupon saving: percent/flat discount PLUS the delivery fee a
  // free-shipping coupon actually waives (bill.shipping is post-coupon).
  const couponSavings =
    couponDiscount + (bill.isFreeShipping && bill.subtotal - couponDiscount < 5000 ? 250 : 0);
  const totalSavings = getCartDiscount() + getBulkSavings() + couponSavings;

  const grandTotal = bill.total;

  if (items.length === 0) {
    return (
      <div className="min-h-screen bg-[#F8F6FC]">
        {/* Header */}
        <header className={`sticky top-0 z-header bg-[#0b0318]/90 backdrop-blur-xl border-b border-white/10 transition-all duration-300 ${headerHidden ? "-translate-y-full" : "translate-y-0"}`}>
          <div className="max-w-[1440px] mx-auto flex items-center gap-3 px-4 py-3">
            <Link href="/" aria-label="Back to home" className="text-white/70 hover:text-white transition-colors">
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <h2 className="text-body-lg font-bold text-white">Shopping Cart</h2>
          </div>
        </header>

        <div className="mx-auto max-w-[600px] py-20 text-center px-4">
          <div className="relative h-24 w-24 rounded-3xl bg-gradient-to-br from-[#150726] to-[#2D1B69] border border-white/10 flex items-center justify-center mx-auto mb-6 shadow-cyber-purple">
            <ShoppingCart className="h-10 w-10 text-[#00BCD4]" />
            <span className="absolute -top-1 -right-1 h-3.5 w-3.5 rounded-full bg-[#00BCD4] shadow-[0_0_8px_#00BCD4] ring-2 ring-[#150726]" />
          </div>
          <h2 className="text-title-lg font-extrabold text-[#150726]">Your cart is empty</h2>
          <p className="mt-2 text-body-sm text-[#9B8CB5]">Add construction materials &amp; tools to your cart to proceed.</p>
          <Link href="/products" className="btn-shine mt-6 inline-flex items-center gap-2 bg-gradient-to-r from-[#7CB518] to-[#5A8010] text-white text-body-sm font-extrabold px-7 py-3 rounded-xl hover:opacity-95 transition-all shadow-cyber-green hover:scale-105 active:scale-95">
            <ArrowLeft className="h-4 w-4" />
            Browse Catalog
          </Link>

          <SavedItemsSection savedItems={savedItems} onMoveToCart={moveToCart} onRemoveSaved={removeSaved} />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F6FC]">
      {/* Header */}
      <header className={`sticky top-0 z-header bg-[#0b0318]/90 backdrop-blur-xl border-b border-white/10 transition-all duration-300 ${headerHidden ? "-translate-y-full" : "translate-y-0"}`}>
        <div className="max-w-[1440px] mx-auto flex items-center gap-3 px-4 py-3">
          <Link href="/products" aria-label="Back to products" className="text-white/70 hover:text-white transition-colors">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div className="flex-1">
            <h2 className="text-body-lg font-bold text-white flex items-center gap-2">
              <span>Shopping Cart</span>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-white/10 text-tiny text-white/80 font-medium">
                {items.length} item{items.length !== 1 ? "s" : ""}
              </span>
            </h2>
          </div>
          <button onClick={clearCart} className="text-caption font-semibold text-[#E91E63] hover:text-[#C2185B] transition-colors">
            Clear Cart
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-[1200px] px-4 py-6 sm:px-6">
        {/* Breadcrumb */}
        <div className="mb-4 flex items-center justify-between">
          <Link href="/products" className="inline-flex items-center gap-1.5 text-caption font-semibold text-[#9B8CB5] hover:text-[#2D1B69] transition-colors">
            <ArrowLeft className="h-3 w-3" /> Continue Shopping
          </Link>
          <div className="hidden sm:flex items-center gap-2 text-micro font-bold text-[#7CB518] bg-[#F0F9E8] px-3 py-1 rounded-full border border-[#7CB518]/25">
            <Sparkles className="h-3.5 w-3.5 text-[#7CB518]" />
            <span>Guaranteed Site Delivery</span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
          {/* Cart Items */}
          <div className="md:col-span-7 lg:col-span-8 space-y-3.5">
            {items.map((item, idx) => {
              const resolved = resolveProduct(item.product);
              const basePrice = getLiveUnitPrice(item);
              const itemPrice = getBulkUnitPrice(item);
              const bulkApplied = isBulkApplied(item);
              const variant = item.variantId ? resolved.variants?.find((v) => v.id === item.variantId) : null;
              const maxStock = variant?.stockLevel ?? resolved.stockLevel;
              const bulkRate = variant?.bulkPrice ?? resolved.bulkPrice;
              const bulkMin = variant?.bulkMinQty ?? resolved.bulkMinQty;
              const moreForBulk = bulkRate != null && bulkMin != null && bulkRate < basePrice && item.quantity < bulkMin
                ? bulkMin - item.quantity
                : 0;
              const unitMrp = variant?.mrp ?? resolved.mrp;
              const discount = unitMrp > itemPrice
                ? Math.round(((unitMrp - itemPrice) / unitMrp) * 100)
                : bulkApplied
                  ? Math.round(((basePrice - itemPrice) / basePrice) * 100)
                  : 0;
              return (
                <Reveal key={`${item.product.id}:${item.variantId || "default"}:${item.shade || "default"}`} delay={Math.min(idx * 60, 300)}>
                <SwipeRow
                  onSave={() => saveForLater(item.product.id, item.variantId ?? "", item.shade ?? "")}
                  onRemove={() => removeItem(item.product.id, item.variantId, item.shade)}
                  className="rounded-2xl"
                >
                <div className="card-2028 card-3d-inner transform-3d specular-sheen flex gap-4 rounded-2xl border border-[#DDD6EE] bg-white p-4 transition-all hover:border-[#2D1B69]/30">
                  {/* Image */}
                  <Link href={productLink(item.product)} className="product-thumb-blend relative h-20 w-20 sm:h-28 sm:w-28 flex-shrink-0 overflow-hidden rounded-xl bg-[#F0ECF9] border border-[#DDD6EE]/50 shadow-sm p-1 flex items-center justify-center">
                    <ProductThumb src={item.product.images?.[0]} alt={item.product.name} className="h-full w-full object-contain" />
                  </Link>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        {item.product.brand && (
                          <p className="text-micro font-semibold text-[#2D1B69]">{item.product.brand}</p>
                        )}
                        <Link href={productLink(item.product)} className="text-body-md font-bold text-[#150726] hover:text-[#2D1B69] line-clamp-2 leading-tight">
                          {item.product.name}
                        </Link>
                        {variant && (
                          <span className="inline-flex items-center gap-1 mt-1 mr-1 px-2 py-0.5 rounded-full bg-[#F0ECF9] text-tiny font-bold text-[#2D1B69]">
                            Size: {variant.label} · {variant.unit}
                          </span>
                        )}
                        {item.shade ? (
                          <span className="inline-flex items-center gap-1.5 mt-1 px-2.5 py-0.5 rounded-full bg-[#2D1B69]/10 text-tiny font-black text-[#2D1B69] border border-[#2D1B69]/20">
                            <span
                              className="h-2.5 w-2.5 rounded-full border border-black/15 shadow-xs"
                              style={{
                                backgroundColor:
                                  item.product.shades?.find((s: any) => s.name === item.shade)?.code ??
                                  (item.shade.startsWith("#") ? item.shade : (item.product.shades?.[0]?.code ?? "#2D1B69")),
                              }}
                            />
                            Shade: {item.shade}
                          </span>
                        ) : isPaintProduct(item.product) || item.product.hasShades ? (
                          <button
                            type="button"
                            onClick={() => setFixShadeProduct(resolveProduct(item.product))}
                            className="inline-flex items-center gap-1 mt-1 rounded-md bg-amber-50 border border-amber-300 px-2 py-0.5 text-tiny font-black text-amber-800 hover:bg-amber-100"
                          >
                            ⚠️ Pick Colour Shade ▾
                          </button>
                        ) : null}
                        <p className="text-micro text-[#9B8CB5] mt-0.5">Seller: {item.product.seller.name}</p>
                      </div>
                      <p className="text-title-md font-extrabold text-[#150726] whitespace-nowrap">
                        ₹{(itemPrice * item.quantity).toLocaleString("en-IN")}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 mt-1.5">
                      {unitMrp > itemPrice && (
                        <span className="text-caption text-[#9B8CB5] line-through">₹{unitMrp.toLocaleString("en-IN")}</span>
                      )}
                      {discount > 0 && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-[#E91E63]/10 text-tiny font-bold text-[#E91E63] border border-[#E91E63]/20">
                          {discount}% OFF
                        </span>
                      )}
                      {resolved.onSale && resolved.saleName && discount === 0 && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#7CB518] text-tiny font-bold text-white">
                          {resolved.saleName}
                        </span>
                      )}
                      {bulkApplied && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FF9800]/10 text-tiny font-bold text-[#FF9800]">
                          <Tag className="h-2.5 w-2.5" />
                          Bulk rate ₹{itemPrice.toLocaleString("en-IN")}
                        </span>
                      )}
                      <span className="text-micro text-[#9B8CB5]">₹{itemPrice.toLocaleString("en-IN")} each</span>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                        {/* Quantity selector */}
                        <div className="flex items-center border border-[#DDD6EE] bg-[#F8F6FC] rounded-xl overflow-hidden shadow-xs">
                          <button
                            onClick={() => updateQuantity(item.product.id, Math.max(item.product.moq, item.quantity - 1), item.variantId, item.shade)}
                            disabled={item.quantity <= item.product.moq}
                            className="h-9 w-9 flex items-center justify-center text-[#150726] hover:bg-white transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="h-9 w-10 flex items-center justify-center text-body-sm font-extrabold text-[#150726] border-x border-[#DDD6EE] bg-white tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            aria-label="Increase quantity"
                            disabled={item.quantity >= maxStock}
                            onClick={() => updateQuantity(item.product.id, Math.min(maxStock, item.quantity + 1), item.variantId, item.shade)}
                            className="h-9 w-9 flex items-center justify-center text-[#150726] hover:bg-white transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        {moreForBulk > 0 && bulkRate != null && (
                          <span className="text-tiny font-bold text-[#FF9800]">
                            +{moreForBulk} more for ₹{bulkRate.toLocaleString("en-IN")} bulk rate
                          </span>
                        )}

                        {/* Delivery badge */}
                        <div className="flex items-center gap-1.5 text-micro bg-[#F0F9E8] px-2.5 py-1 rounded-full border border-[#7CB518]/20">
                          <span className="h-2 w-2 rounded-full bg-[#7CB518] shadow-[0_0_6px_#7CB518]" />
                          <Clock className="h-3 w-3 text-[#7CB518]" />
                          <span className="font-bold text-[#150726]">Tomorrow</span>
                          {item.product.freeDelivery && (
                            <span className="ml-1 px-1.5 py-px rounded bg-[#7CB518]/20 text-tiny font-black text-[#7CB518]">FREE</span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => saveForLater(item.product.id, item.variantId ?? "", item.shade ?? "")}
                          className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-micro font-semibold text-[#9B8CB5] hover:bg-[#F0ECF9] hover:text-[#2D1B69] transition-colors"
                        >
                          <Heart className="h-3.5 w-3.5" /> Save
                        </button>
                        <button
                          onClick={() => removeItem(item.product.id, item.variantId, item.shade)}
                          className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-micro font-semibold text-[#E91E63] hover:bg-[#E91E63]/10 transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Remove
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
                </SwipeRow>
                </Reveal>
              );
            })}

            {/* Saved for Later */}
            <SavedItemsSection savedItems={savedItems} onMoveToCart={moveToCart} onRemoveSaved={removeSaved} />
          </div>

          {/* Order Summary */}
          <div className="md:col-span-5 lg:col-span-4">
            <div className="sticky top-20 space-y-4">
              {/* Coupon */}
              <div className="card-2028 rounded-2xl border border-[#DDD6EE] bg-white p-5 shadow-xs">
                <h4 className="flex items-center gap-2 text-body-md font-bold text-[#150726]">
                  <Tag className="h-4 w-4 text-[#2D1B69]" /> Apply Coupon
                </h4>
                <div className="mt-3 flex gap-2">
                  <input
                    type="text"
                    placeholder="Enter code"
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value)}
                    className="h-10 min-w-0 flex-1 rounded-xl border-2 border-[#DDD6EE] bg-white px-3 text-body-lg text-[#150726] focus:outline-none focus:border-[#7CB518] focus:ring-2 focus:ring-[#7CB518]/10 transition-all font-mono uppercase"
                  />
                  <button
                    onClick={handleApplyCoupon}
                    disabled={!couponCode}
                    className="h-10 shrink-0 px-4 sm:px-5 rounded-xl bg-[#2D1B69] text-white text-caption font-bold hover:bg-[#1E1245] transition-all disabled:opacity-40 disabled:cursor-not-allowed shadow-xs"
                  >
                    Apply
                  </button>
                </div>
                {couponApplied && appliedCoupon && (
                  <div className="mt-2.5 flex items-center justify-between gap-1.5 text-caption text-[#7CB518] font-bold bg-[#F0F9E8] px-3 py-1.5 rounded-lg border border-[#7CB518]/25">
                    <span className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5" /> {appliedCoupon.code} applied! {appliedCoupon.discountType === "free_shipping" ? "Free delivery unlocked!" : `Save ₹${couponDiscount.toLocaleString("en-IN")}`}</span>
                    <button onClick={() => { removeCoupon(); setCouponCode(""); }} className="text-micro text-[#9B8CB5] hover:text-[#E91E63] font-bold">Remove</button>
                  </div>
                )}
                {!couponApplied && couponError && (
                  <p className="mt-2 text-micro text-[#E91E63] font-semibold">{couponError}</p>
                )}
                {!couponApplied && !couponError && (() => {
                  const best = useCouponStore.getState().getBestCoupon(getCartTotal());
                  return best ? (
                    <button
                      onClick={() => setCouponCode(best.code)}
                      className="mt-2.5 flex items-center gap-1 text-micro font-bold text-[#7CB518] hover:underline"
                    >
                      <Sparkles className="h-3 w-3" /> Best offer for you: {best.code} — tap to apply
                    </button>
                  ) : null;
                })()}
              </div>

              {/* Savings pill — Blinkit bill header */}
              {totalSavings > 0 && (
                <div className="flex items-center justify-between px-4 py-3 bg-[#FFF4EC] border border-[#FFD0AF] rounded-2xl shadow-xs">
                  <div className="flex items-center gap-2">
                    <span className="text-sm">🎉</span>
                    <p className="text-caption font-bold text-[#150726]">Total Order Savings</p>
                  </div>
                  <p className="text-caption font-black text-[#150726] tabular-nums">
                    ₹{totalSavings.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                  </p>
                </div>
              )}

              {/* Free delivery progress bar */}
              <div className="mt-4 rounded-xl border border-[#DDD6EE] bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-body-sm font-bold text-[#150726]">Free Delivery</h4>
                  <span className="text-tiny font-bold text-[#7CB518]">
                    {bill.shipping === 0
                      ? "Unlocked ✓"
                      : `₹${Math.max(0, 5000 - getCartTotal()).toLocaleString("en-IN")} more`}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-[#F0ECF9] overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#7CB518] to-[#5A8010] transition-all duration-700 ease-out"
                    style={{ width: `${Math.min(100, (getCartTotal() / 5000) * 100)}%` }}
                  />
                </div>
                <p className="mt-1.5 text-tiny text-[#9B8CB5] text-center">
                  {bill.shipping === 0 ? "🎉 Free delivery unlocked!" : "Add more items to get free delivery on orders above ₹5,000"}
                </p>
              </div>

              {/* Price Details */}
              <div className="card-2028 rounded-2xl border border-[#DDD6EE] bg-white p-5 shadow-xs">
                <h4 className="text-body-md font-bold text-[#150726]">Price Details</h4>
                <div className="mt-3 space-y-2.5">
                  <div className="flex justify-between text-body-sm">
                    <span className="text-[#9B8CB5]">Price ({items.length} item{items.length !== 1 ? "s" : ""})</span>
                    <span className="text-[#150726] font-medium">₹{getCartMRP().toLocaleString("en-IN")}</span>
                  </div>
                  <div className="flex justify-between text-body-sm">
                    <span className="text-[#7CB518]">Discount</span>
                    <span className="text-[#7CB518] font-bold">-₹{getCartDiscount().toLocaleString("en-IN")}</span>
                  </div>
                  {getBulkSavings() > 0 && (
                    <div className="flex justify-between text-body-sm">
                      <span className="text-[#FF9800]">Bulk quantity savings</span>
                      <span className="text-[#FF9800] font-bold">-₹{getBulkSavings().toLocaleString("en-IN")}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-body-sm">
                    <span className="text-[#9B8CB5]">Delivery</span>
                    <span className={bill.shipping === 0 ? "text-[#7CB518] font-bold" : "text-[#150726] font-medium"}>
                      {bill.shipping === 0 ? "FREE" : `₹${bill.shipping}`}
                    </span>
                  </div>
                  <div className="flex justify-between text-body-sm">
                    <span className="text-[#9B8CB5]">GST (estimated)</span>
                    <span className="text-[#150726] font-medium">₹{bill.gst.toLocaleString("en-IN", { maximumFractionDigits: 0 })}</span>
                  </div>
                  {couponApplied && (
                    <div className="flex justify-between text-body-sm">
                      <span className="text-[#7CB518]">Coupon Discount</span>
                      <span className="text-[#7CB518] font-bold">-₹{couponDiscount.toLocaleString("en-IN")}</span>
                    </div>
                  )}
                  <div className="border-t border-[#DDD6EE] pt-3 flex justify-between items-center">
                    <span className="text-body-lg font-extrabold text-[#150726]">Total</span>
                    <div className="text-right">
                      <span className="text-title-lg font-black text-[#2D1B69]">₹{grandTotal.toLocaleString("en-IN", { maximumFractionDigits: 0 })}</span>
                      {totalSavings > 0 && (
                        <p className="text-micro font-bold text-[#7CB518] mt-0.5">
                          You save ₹{totalSavings.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Estimated delivery */}
                <div className="mt-4 flex items-center gap-2.5 rounded-xl bg-[#F0F9E8] border border-[#C5E1A5] px-3.5 py-2.5">
                  <Truck className="h-4 w-4 text-[#7CB518] flex-shrink-0" />
                  <div>
                    <p className="text-caption font-bold text-[#5A8010]">Estimated delivery: Tomorrow</p>
                    <p className="text-tiny text-[#7CB518]">Express 60-min and timed slots selectable at checkout</p>
                  </div>
                </div>

                <Link href="/checkout" className="block">
                  <button className="btn-shine specular-sheen mt-5 w-full h-12 rounded-xl bg-gradient-to-r from-[#7CB518] to-[#5A8010] text-white text-body-md font-extrabold shadow-cyber-green transition-all hover:scale-[1.02] active:scale-[0.98]">
                    Place Order →
                  </button>
                </Link>

                {/* WhatsApp quote: forward this cart (items + total) for approval */}
                <button
                  type="button"
                  onClick={() => {
                    const text = buildCartShareText(
                      items.map((item) => ({
                        name: resolveProduct(item.product).name,
                        quantity: item.quantity,
                        unitPrice: getBulkUnitPrice(item),
                      })),
                      {
                        total: grandTotal,
                        savings: totalSavings,
                        url: `${window.location.origin}/cart`,
                      },
                    );
                    window.open(buildWhatsAppShareUrl(text), "_blank", "noopener,noreferrer");
                  }}
                  className="mt-2.5 flex w-full h-11 items-center justify-center gap-2 rounded-xl border-2 border-[#7CB518] bg-white text-body-sm font-extrabold text-[#5A8010] transition-all hover:bg-[#F0F9E8] active:scale-[0.98] cursor-pointer"
                >
                  <MessageCircle className="h-5 w-5" /> Send Quote on WhatsApp
                </button>

                <div className="mt-4 pt-3 border-t border-[#DDD6EE]/60 space-y-2">
                  <div className="flex items-center gap-2 text-micro text-[#9B8CB5]">
                    <Shield className="h-3.5 w-3.5 text-[#2D1B69]" /> Secure checkout · 256-bit SSL encrypted
                  </div>
                  <div className="flex items-center gap-2 text-micro text-[#9B8CB5]">
                    <Truck className="h-3.5 w-3.5 text-[#7CB518]" /> Free delivery on orders above ₹5,000
                  </div>
                  <div className="flex items-center gap-2 text-micro text-[#9B8CB5]">
                    <Package className="h-3.5 w-3.5 text-[#00BCD4]" /> 7-day verified item returns
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Mobile sticky total — clears the support-chat gutter on the right */}
        <div className="dock-bar lg:hidden sticky z-sticky ml-4 mr-20 mb-4">
          <div className="flex items-center gap-3 rounded-2xl bg-[#0b0318]/95 backdrop-blur-xl border border-white/10 pl-4 pr-2 py-2.5 shadow-glass-elevated">
            <div className="flex-1 min-w-0">
              <p className="text-tiny text-white/60 uppercase font-semibold">Total Amount</p>
              <p className="text-body-lg font-black text-white tabular-nums">{formatINR(grandTotal)}</p>
            </div>
            <Link
              href="/checkout"
              className="btn-shine specular-sheen rounded-xl bg-gradient-to-r from-[#7CB518] to-[#5A8010] px-5 py-2.5 text-body-sm font-extrabold text-white flex-shrink-0 shadow-cyber-green"
            >
              Order →
            </Link>
          </div>
        </div>
      </div>
      {fixShadeProduct && (
        <VariantOptionsModal
          open={Boolean(fixShadeProduct)}
          onClose={() => setFixShadeProduct(null)}
          product={fixShadeProduct}
        />
      )}
    </div>
  );
}
