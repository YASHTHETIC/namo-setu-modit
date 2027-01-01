"use client";

import { use, useState, useMemo, useCallback, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { ImageGuard } from "@/components/product-thumb";
import Link from "next/link";
import { ChevronRight, Star, Truck, Shield, RotateCcw, MapPin, Minus, Plus, ShoppingCart, Zap, Package, CheckCircle2, Store, Clock, CreditCard, ArrowLeft, Ruler, Sparkles } from "lucide-react";
import { Button, Badge, StarRating, PriceDisplay, QuantitySelector } from "@/lib/modit-ui";
import { ShadePicker } from "@/components/shade-picker";
import { AiRoomVisualizer } from "@/components/ai-room-visualizer";
import { ProductZoom3DViewer } from "@/components/product-zoom-3d-viewer";
import { AmazonInspectionModal } from "@/components/amazon-inspection-modal";
import { Reveal } from "@/components/reveal";
import { OutOfStockSubstitutes } from "@/components/out-of-stock-substitutes";
import { usePincode } from "@/lib/pincode-context";
import { useRequireLogin } from "@/lib/use-auth";
import { useAddToCart } from "@/lib/use-add-to-cart";
import { useCartStore } from "@/lib/cart-store";
import { useMounted } from "@/lib/use-mounted";
import { formatINR, productLink } from "@/lib/utils";
import { useWishlistToggle } from "@/lib/use-wishlist-toggle";
import { useRecentlyViewed } from "@/lib/recently-viewed";
import { useProduct, useProducts, type Product } from "@/lib/api-hooks";
import { resolveProduct } from "@/lib/pricing";
import { useAdminStore } from "@/lib/admin-store";
import { useSupplierStore } from "@/lib/supplier-store";
import { RFQModal } from "@/components/rfq-modal";
import { ProductCard3D } from "@/components/product-card-3d";
import { haptic } from "@/lib/haptics";
import { MessageSquareQuote, Bell } from "lucide-react";
import { useStockAlertStore } from "@/lib/stock-alert-store";
import { buildProductShareText, buildWhatsAppShareUrl } from "@/lib/share-product";
import { notifyOrderEvent } from "@/lib/order-notifications";

const CATEGORY_ACCENTS: Record<string, string> = {
  cement: "#7CB518",
  painting: "#F8CB46",
  lighting: "#00BCD4",
  tiling: "#E91E63",
  electrical: "#F8CB46",
  plumbing: "#00BCD4",
  steel: "#7CB518",
};

function getCatAccent(slug?: string): string {
  return (slug && CATEGORY_ACCENTS[slug.toLowerCase()]) || "#7CB518";
}

/** Stable 32-bit string hash (deterministic shuffle seed — SSR-safe). */
function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export default function ProductDetailPage({
  params,
  initialProduct,
}: {
  params: Promise<{ id: string }>;
  initialProduct?: Product;
}) {
  const router = useRouter();
  const { id } = use(params);
  const fetched = useProduct(id);
  // Hydration gate: SSR renders the static initialProduct (or the loading
  // state when there is none). If the live API result lands before hydration
  // completes, swapping it in during the hydration render mismatches the
  // server HTML (React error 418, intermittent under fast prod loads). So the API
  // product only takes over after mount; first client render always
  // matches the server exactly.
  const mounted = useMounted();
  const rawProduct = mounted
    ? ((fetched.data as Product | undefined) ?? initialProduct)
    : initialProduct;
  const isLoading = fetched.isLoading && !initialProduct;
  const adminOverrides = useAdminStore((s) => s.overrides);
  const adminSales = useAdminStore((s) => s.sales);
  const adminSuppliers = useSupplierStore((s) => s.suppliers);
  // Admin overrides + active sale applied live
  const product = useMemo(
    () => (rawProduct ? resolveProduct(rawProduct as Product) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rawProduct, adminOverrides, adminSales, adminSuppliers]
  );
  const tryAdd = useAddToCart();
  const addRecentlyViewed = useRecentlyViewed((s) => s.addProduct);

  const [selectedImage, setSelectedImage] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  // Clamp the gallery index: navigating between products can reuse this
  // component with a smaller images array (index 3 of 4 → index 3 of 1).
  const safeImageIndex = Math.max(0, Math.min(selectedImage, Math.max(0, (product?.images.length ?? 1) - 1)));
  useEffect(() => {
    setSelectedImage(0);
  }, [product?.id]);
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const [toastVisible, setToastVisible] = useState(false);
  const [shared, setShared] = useState(false);
  const [activeTab, setActiveTab] = useState<"details" | "specs" | "delivery">("details");
  const [selectedVariant, setSelectedVariant] = useState<string | null>(null);

  useEffect(() => {
    if (product?.defaultVariantId) {
      setSelectedVariant((prev) => {
        if (!prev || !product.variants?.some((v) => v.id === prev)) {
          return product.defaultVariantId ?? null;
        }
        return prev;
      });
    }
  }, [product?.id, product?.defaultVariantId, product?.variants]);

  const [selectedShade, setSelectedShade] = useState<string | null>(() => {
    if (initialProduct?.hasShades && initialProduct.shades?.length) {
      return (
        initialProduct.shades.find((s) => s.name === "Soft Lilac")?.name ??
        initialProduct.shades[0]?.name ??
        null
      );
    }
    return null;
  });

  useEffect(() => {
    if (!product?.hasShades || !product.shades?.length) {
      setSelectedShade(null);
      setCustomColorCode("");
      return;
    }
    setSelectedShade((prev) => {
      if (prev && product.shades?.some((s) => s.name === prev)) return prev;
      return (
        product.shades?.find((s) => s.name === "Soft Lilac")?.name ??
        product.shades?.[0]?.name ??
        null
      );
    });
  }, [product?.id, product?.hasShades, product?.shades]);
  const [visualizerOpen, setVisualizerOpen] = useState(false);
  const [rfqOpen, setRfqOpen] = useState(false);
  const [stockEmail, setStockEmail] = useState("");
  const [stockNotifyAsked, setStockNotifyAsked] = useState(false);
  const addStockAlert = useStockAlertStore((s) => s.addAlert);
  const hasStockAlert = useStockAlertStore((s) => s.hasAlert(product?.id ?? ""));
  const removeStockAlert = useStockAlertStore((s) => s.removeAlert);
  const [customColorCode, setCustomColorCode] = useState("");
  const [shadeWarning, setShadeWarning] = useState(false);

  /* Ambient shade-preview lighting: hovering a paint shade shifts the page
     atmospheric accent to that color; leaving restores the category default. */
  const [ambientAccentOverride, setAmbientAccentOverride] = useState<string | null>(null);
  const defaultAmbientAccentRef = useRef<string>("#7CB518");
  useEffect(() => {
    if (typeof document === "undefined") return;
    const catAccent = getCatAccent(product?.categorySlug);
    defaultAmbientAccentRef.current = catAccent;
    document.documentElement.style.setProperty("--ambient-accent", catAccent);
  }, [product?.categorySlug]);

  const handleShadeHover = (hex: string) => {
    setAmbientAccentOverride(hex);
    if (typeof document !== "undefined") document.documentElement.style.setProperty("--ambient-accent", hex);
  };
  const handleShadeLeave = () => {
    setAmbientAccentOverride(null);
    if (typeof document !== "undefined") document.documentElement.style.setProperty("--ambient-accent", defaultAmbientAccentRef.current);
  };

  const activeShadeHex = useMemo(() => {
    if (ambientAccentOverride) return ambientAccentOverride;
    if (customColorCode && customColorCode.length === 7) return customColorCode;
    const s = product?.shades?.find((sh) => sh.name === selectedShade);
    return s?.code ?? null;
  }, [ambientAccentOverride, customColorCode, product?.shades, selectedShade]);

  useEffect(() => {
    if (product) addRecentlyViewed(product);
  }, [product, addRecentlyViewed]);

  const { wishlisted, toggle: toggleWishlist } = useWishlistToggle(product);
  const { pincode: deliveryPincode, serviceable: areaServiceable } = usePincode();
  const requireLogin = useRequireLogin();
  const areaBlocked = Boolean(deliveryPincode) && !areaServiceable;

  /* Spatial sticky buy bar — lifts up from bottom-right once the user
     scrolls past the hero, with macro tilt + haptic add. Desktop only. */
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onScroll = () => setScrolled(window.scrollY > 320);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const handleSpatialAdd = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (areaBlocked) return;
    haptic("success");
    handleAddToCart();
  };

  // Related/bought-together rails: one small category-scoped query instead
  // of dragging the whole catalog (page_size 2000) into every PDP.
  const { data: categoryProducts = [] } = useProducts(
    product ? { category_slug: product.categorySlug, page_size: 14, slim: true } : undefined,
    { enabled: Boolean(product?.categorySlug) }
  );
  // Mount-gated for the same hydration reason as the main product above:
  // useProducts can resolve synchronously from the static catalog / warm
  // cache before hydration completes, which would render the related rails
  // on the client while SSR rendered them empty. Empty until mounted.
  const categoryList = useMemo(
    () => (mounted ? categoryProducts : []) as Product[],
    [mounted, categoryProducts]
  );

  const relatedProducts = useMemo(() => {
    if (!product) return [];
    return categoryList
      .filter((p) => p.id !== product.id)
      .slice(0, 6);
  }, [product, categoryList]);

  // Deterministic "shuffle" keyed to the current product: a plain
  // Math.random() sort here would run once during SSR and once at hydration,
  // yielding different orders and breaking React hydration. Hashing the ids
  // gives the same scrambled order on server and client while still varying
  // per product.
  const frequentlyBought = useMemo(() => {
    if (!product) return [];
    const seed = hashString(product.id);
    return categoryList
      .filter((p) => p.id !== product.id && p.inStock)
      .slice(0, 20)
      .map((p) => ({ p, k: hashString(`${seed}:${p.id}`) }))
      .sort((a, b) => a.k - b.k)
      .map(({ p }) => p)
      .slice(0, 4);
  }, [product, categoryList]);

  const activeVariantId = selectedVariant ?? product?.defaultVariantId ?? null;
  const hasShadeOptions = Boolean(product?.hasShades && product?.shades && product.shades.length > 0);
  const chosenShadeColor = hasShadeOptions ? ((selectedShade || customColorCode) || undefined) : undefined;

  const handleAddToCart = useCallback(() => {
    if (!product) return;
    if (hasShadeOptions && !selectedShade && !customColorCode) {
      setShadeWarning(true);
      const el = document.getElementById("shade-picker-section");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setShadeWarning(false);
    if (!tryAdd(product, quantity, activeVariantId ?? undefined, chosenShadeColor)) return;
    setAdded(true);
    setToastVisible(true);
    setTimeout(() => {
      setAdded(false);
      setToastVisible(false);
    }, 3000);
  }, [product, hasShadeOptions, quantity, tryAdd, activeVariantId, selectedShade, customColorCode, chosenShadeColor]);

  const handleBuyNow = useCallback(() => {
    if (!product) return;
    if (hasShadeOptions && !selectedShade && !customColorCode) {
      setShadeWarning(true);
      const el = document.getElementById("shade-picker-section");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setShadeWarning(false);
    if (!tryAdd(product, quantity, activeVariantId ?? undefined, chosenShadeColor)) return;
    router.push("/checkout");
  }, [router, product, hasShadeOptions, quantity, tryAdd, activeVariantId, selectedShade, customColorCode, chosenShadeColor]);

  // Blinkit stepper: current selection's cart qty, adjustable in place.
  // Mount-gated: persisted cart is empty on the server, so the stepper must
  // not render until after hydration (mismatch flash otherwise).
  const cartLines = useCartStore((s) => s.items);
  const stepDown = useCartStore((s) => s.stepDown);
  const inCartQty = !mounted || !product
    ? 0
    : cartLines
        .filter(
          (i) =>
            i.product.id === product.id &&
            (i.variantId ?? null) === (activeVariantId ?? null) &&
            (i.shade ?? null) === (selectedShade ?? null)
        )
        .reduce((s, i) => s + i.quantity, 0);

  const handleCopyShare = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setShared(true);
      setTimeout(() => setShared(false), 2000);
    } catch {
      /* clipboard unavailable */
    }
  }, []);

  const handleShare = useCallback(async () => {
    if (!product) return;
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: product.name, text: product.name, url });
      } catch {
        /* user dismissed the share sheet — do nothing */
      }
      return;
    }
    await handleCopyShare();
  }, [product, handleCopyShare]);

  const activeVariant = useMemo(() => {
    if (!product?.variants || !activeVariantId) return null;
    return product.variants.find((v) => v.id === activeVariantId) ?? null;
  }, [product, activeVariantId]);

  const displayPrice = activeVariant?.price ?? product?.price ?? 0;
  const displayMrp = activeVariant?.mrp ?? product?.mrp ?? 0;
  // WhatsApp share text carries the variant-aware live price (quote-ready).
  const shareText = useMemo(() => {
    if (!product || !mounted || displayPrice <= 0) return "";
    return buildProductShareText({
      name: product.name,
      price: displayPrice,
      mrp: displayMrp,
      url: window.location.href,
    });
  }, [product, mounted, displayPrice, displayMrp]);
  const whatsappShareUrl = shareText ? buildWhatsAppShareUrl(shareText) : undefined;
  const displayUnit = activeVariant?.unit ?? product?.unit ?? "";
  const displayDiscount = activeVariant?.discount ?? product?.discount ?? 0;
  const displayStock = activeVariant?.stockLevel ?? product?.stockLevel ?? 0;
  const outOfStock = !product?.inStock || displayStock <= 0;

  if (isLoading) {
    return (
      <div className="mx-auto max-w-[1400px] py-4 sm:px-6 pb-24 lg:pb-4">
        <div className="mb-4 h-4 w-48 rounded skeleton-card" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="aspect-square rounded-2xl skeleton-card" />
          <div className="space-y-3">
            <div className="h-6 w-3/4 rounded skeleton-card" />
            <div className="h-10 w-1/2 rounded skeleton-card" />
            <div className="h-24 rounded-2xl skeleton-card" />
            <div className="h-12 rounded-xl skeleton-card" />
          </div>
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="mx-auto max-w-[1400px] py-20 text-center">
        <Package className="mx-auto mb-4 h-16 w-16 text-[var(--text-muted)]/30" />
        <h2 className="text-xl font-bold text-[var(--text-primary)]">Product Not Found</h2>
        <p className="mt-2 text-sm text-[var(--text-muted)]">The product you are looking for does not exist.</p>
        <Link href="/products" className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-[var(--brand)] hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to Products
        </Link>
      </div>
    );
  }

  const specs = Object.entries(product.specifications);

  return (
    <div className="fx-page mx-auto max-w-[1400px] px-4 py-4 sm:px-6 pb-[152px] lg:pb-4">
      {/* Add-to-cart toast */}
      <div className={`cart-toast${toastVisible ? " is-visible" : ""}`} role="status" aria-live="polite">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="20 6 9 17 4 12" />
        </svg>
        <span>Added to cart</span>
      </div>
      {/* Product + BreadcrumbList JSON-LD is rendered by the server page — a
          second client-side copy on the same URL would emit two conflicting
          Product nodes to search engines. */}
      {/* Breadcrumb */}
      <nav className="mb-4 flex items-center gap-2 text-xs text-[var(--text-muted)] overflow-x-auto scrollbar-hide pb-1">
        <Link href="/" className="hover:text-[var(--brand)] whitespace-nowrap">Home</Link>
        <ChevronRight className="h-3 w-3 flex-shrink-0" />
        <Link href="/products" className="hover:text-[var(--brand)] whitespace-nowrap">Products</Link>
        <ChevronRight className="h-3 w-3 flex-shrink-0" />
        <Link href={`/products?category=${product.categorySlug}`} className="hover:text-[var(--brand)] whitespace-nowrap">{product.category}</Link>
        <ChevronRight className="h-3 w-3 flex-shrink-0" />
        <span className="text-[var(--text-primary)] font-medium truncate max-w-[40vw] sm:max-w-[320px]" title={product.name}>{product.name}</span>
      </nav>

      <div className="grid grid-cols-1 gap-6 md:gap-8 md:grid-cols-12">
        {/* Left: Image Gallery with Dynamic Ambient Shade Backdrop */}
        <div className="md:col-span-6 lg:col-span-5 relative">
          <div
            className="pointer-events-none absolute -inset-6 rounded-3xl blur-3xl opacity-25 transition-all duration-700 -z-10"
            style={{
              backgroundColor: activeShadeHex || defaultAmbientAccentRef.current,
            }}
          />
          <div className="md:sticky md:top-24">
            {/* Main Image with Interactive Amazon-style Zoom & 3D Look */}
            <ProductZoom3DViewer
              images={product.images}
              productName={product.name}
              safeImageIndex={safeImageIndex}
              setSelectedImage={setSelectedImage}
              wishlisted={wishlisted}
              toggleWishlist={toggleWishlist}
              shared={shared}
              handleShare={handleShare}
              onCopyShare={handleCopyShare}
              whatsappShareUrl={whatsappShareUrl}
              onOpenLightbox={() => setLightboxOpen(true)}
              isPaintProduct={hasShadeOptions}
              selectedShadeColor={
                hasShadeOptions
                  ? (product.shades?.find((s) => s.name === selectedShade)?.code ??
                    (customColorCode ? `#${customColorCode.replace("#", "")}` : null))
                  : null
              }
              selectedShadeName={
                hasShadeOptions
                  ? (selectedShade || (customColorCode ? `Code ${customColorCode}` : null))
                  : null
              }
              shades={product.shades}
              onSelectShade={(s) => {
                setSelectedShade(s);
                setShadeWarning(false);
              }}
            />

            {/* Thumbnails — horizontal scroll on mobile */}
            {product.images.length > 1 && (
              <div className="mt-3 flex gap-2 overflow-x-auto scrollbar-hide pb-1 snap-x">
                {product.images.map((img, i) => (
                  <button
                    key={i}
                    onClick={() => setSelectedImage(i)}
                    aria-pressed={i === selectedImage}
                    aria-label={`View image ${i + 1}`}
                    className={`h-14 w-14 sm:h-16 sm:w-16 flex-shrink-0 snap-start overflow-hidden rounded-lg border-2 transition-all ${
                      i === selectedImage
                        ? "border-[var(--green)] shadow-md shadow-green-500/20"
                        : "border-[var(--border)] hover:border-[var(--green)]/50"
                    }`}
                  >
                    <ImageGuard src={img} alt={product.name} width={64} height={64} loading="lazy" className="h-full w-full object-contain p-0.5" />
                  </button>
                ))}
              </div>
            )}

      {/* Amazon-Style 3D & Ultra Zoom Inspection Window (Manager: "amazon m dekha hoga apne zoom and 3d look available hote h") */}
      <AmazonInspectionModal
        open={lightboxOpen}
        onClose={() => setLightboxOpen(false)}
        images={product.images}
        productName={product.name}
        price={activeVariant?.price ?? product.price}
        unit={activeVariant?.unit ?? product.unit}
        initialImageIndex={safeImageIndex}
        isPaintProduct={hasShadeOptions}
        shades={product.shades}
        selectedShade={selectedShade}
        onSelectShade={(s) => setSelectedShade(s)}
        onAddToCart={handleAddToCart}
      />

            {/* Trust badges — below gallery on mobile */}
            <div className="mt-4 grid grid-cols-3 gap-2 lg:hidden">
              {[
                { icon: Shield, label: "Genuine", sub: "100% Verified" },
                { icon: CreditCard, label: "Secure", sub: "SSL Payment" },
                { icon: RotateCcw, label: "Returns", sub: "7 Days" },
              ].map(({ icon: Icon, label, sub }) => (
                <div key={label} className="flex flex-col items-center gap-1 rounded-xl border border-[var(--border)] bg-white p-2.5 text-center">
                  <Icon className="h-4 w-4 text-[var(--green)]" />
                  <span className="text-tiny font-bold text-[var(--text-primary)]">{label}</span>
                  <span className="text-tiny text-[var(--text-muted)]">{sub}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Product Info + Buy Box */}
        <div className="md:col-span-6 lg:col-span-7 space-y-6">
          <Reveal direction="right">
          {/* Brand & Title (Canva Style for Paints from Pic 3) */}
          <div>
            {hasShadeOptions && (
              <div className="mb-3 rounded-2xl bg-gradient-to-br from-[#F5F2FC] via-[#EDE8F5] to-[#E0F7FA]/30 border border-[#2D1B69]/15 p-4 sm:p-5 relative overflow-hidden shadow-xs">
                {/* Decorative Ambient Swatch Aura in Corner */}
                <div
                  className="pointer-events-none absolute -right-6 -bottom-6 h-36 w-36 rounded-full blur-2xl opacity-45 transition-all duration-500"
                  style={{
                    backgroundColor: activeShadeHex || defaultAmbientAccentRef.current,
                  }}
                />
                <div className="relative z-10">
                  <span className="text-micro font-mono font-black uppercase tracking-wider text-[#7CB518] flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#7CB518]" />
                    THE ULTIMATE EXTERIOR FINISH
                  </span>
                  <h2 className="text-2xl sm:text-3xl font-black text-[#150726] tracking-tight mt-1">
                    Walls that <span className="bg-gradient-to-r from-[#2D1B69] via-[#4A2D8A] to-[#7CB518] bg-clip-text text-transparent">stand out.</span>
                  </h2>
                  <p className="text-body-sm text-[#6B5B83] mt-1.5 leading-relaxed">
                    Meet {product.name} — a premium emulsion crafted to bring exceptional beauty, rich depth, and lasting confidence to every wall.
                  </p>
                  <div className="mt-3 flex items-center gap-2 flex-wrap">
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-tiny font-extrabold text-[#2D1B69] shadow-xs border border-[#EDE7F6]">
                      <span className="text-amber-500 font-black">★★★★★</span>
                      <span>Premium finish · {activeVariant?.label || product.unit}</span>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-tiny font-bold text-[#6B5B83] shadow-xs border border-[#EDE7F6]">
                      ✦ 100% WASHABLE
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-tiny font-bold text-[#6B5B83] shadow-xs border border-[#EDE7F6]">
                      ✦ 8-YR WARRANTY
                    </span>
                  </div>
                </div>
              </div>
            )}
            {product.brand && (
              <Link href={`/products?brand=${product.brandSlug}`} className="text-sm font-semibold text-[var(--brand)] hover:underline">
                {product.brand}
              </Link>
            )}
            <h1 className="mt-1 text-title-lg font-bold text-[var(--text-primary)] lg:text-3xl">
              {product.name}
            </h1>
            <div className="mt-2 flex items-center gap-3">
              <StarRating rating={product.rating} count={product.reviewCount} size="md" />
              <span className="text-xs text-[var(--text-muted)]">SKU: {product.sku}</span>
            </div>
            {product.seller?.name && (
              <p className="mt-1.5 text-xs text-[var(--text-muted)]">
                Sold by <span className="font-semibold text-[var(--text-primary)]">{product.seller.name}</span>
                {product.seller.isVerified ? " ✓" : ""} · Marketplace item, price set by seller
              </p>
            )}
          </div>

          {/* Price Block */}
          <div className="rounded-xl border border-[var(--border)] bg-white p-4 sm:p-5">
            {/* Delivery promise bar */}
            <div className="rounded-xl bg-gradient-to-r from-[#7CB518]/10 to-[#00BCD4]/10 border border-[#7CB518]/20 p-2.5 mb-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 rounded-full bg-[#7CB518] flex items-center justify-center">
                    <Truck className="h-4 w-4 text-white" />
                  </div>
                  <div>
                    <p className="text-caption font-bold text-[#150726]">Delivery in 60 minutes</p>
                    <p className="text-tiny text-[#9B8CB5]">Order now for fastest dispatch</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-tiny text-[#9B8CB5]">Tomorrow by</p>
                  <p className="text-caption font-bold text-[#7CB518]">10:00 AM</p>
                </div>
              </div>
            </div>

            {/* Delivery + Cashback badges */}
            <div className="flex items-center gap-2 mb-3 flex-wrap">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F9FC] border border-[#00BCD4]/20 px-2.5 py-1 text-micro font-bold text-[#00BCD4]">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>
                60 Min Delivery
              </span>
              {product.cashbackPercent && product.cashbackPercent > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FCE4EC] border border-[#E91E63]/20 px-2.5 py-1 text-micro font-bold text-[#E91E63]">
                  Assured {product.cashbackPercent}% Cashback
                </span>
              )}
              {product.freeDelivery && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#F0F9E8] border border-[#7CB518]/20 px-2.5 py-1 text-micro font-bold text-[#7CB518]">
                  Free Delivery
                </span>
              )}
            </div>
            <PriceDisplay
              price={displayPrice}
              mrp={displayMrp}
              discount={displayDiscount}
              bulkPrice={activeVariant?.bulkPrice ?? product.bulkPrice}
              bulkLabel={activeVariant ? (activeVariant.bulkPrice != null && activeVariant.bulkMinQty != null ? `Bulk: ₹${activeVariant.bulkPrice.toLocaleString("en-IN")} at ${activeVariant.bulkMinQty}+` : undefined) : product.bulkLabel}
              unit={displayUnit}
              size="lg"
            />
            {product.reviewCount > 0 && (
              <Link
                href={`/products/${product.id}/reviews`}
                className="mt-2 inline-flex items-center gap-1.5 text-caption text-[var(--text-secondary)] hover:text-[var(--brand)] transition-colors"
              >
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                <span className="font-bold text-[var(--text-primary)]">{product.rating.toFixed(1)}</span>
                <span>· {product.reviewCount.toLocaleString("en-IN")} reviews</span>
                <ChevronRight className="h-3 w-3" />
              </Link>
            )}
            <div className="mt-3 flex items-center gap-4 text-xs text-[var(--text-muted)] flex-wrap">
              <span className="flex items-center gap-1">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
                + {product.gstCode} collected at checkout
              </span>
              <span>·</span>
              <span>MOQ: {product.moq} {activeVariant?.unitCode ?? product.unitCode}</span>
              {displayStock <= 100 && displayStock > 0 && (
                <>
                  <span>·</span>
                  <span className="text-[#E91E63] font-semibold">Only {displayStock} left</span>
                </>
              )}
            </div>
          </div>

          {/* Size Selector */}
          {product.variants && product.variants.length > 0 && (
            <div className="rounded-xl border border-[var(--border)] bg-white p-4">
              <h4 className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)] mb-3">
                <Ruler className="h-4 w-4 text-[var(--brand)]" />
                Select Size
              </h4>
              <div className="flex flex-wrap gap-2">
                {product.variants.map((variant) => {
                  const isSelected = activeVariantId === variant.id;
                  const variantDiscount = variant.mrp > variant.price
                    ? Math.round(((variant.mrp - variant.price) / variant.mrp) * 100)
                    : 0;
                  return (
                    <button
                      key={variant.id}
                      onClick={() => setSelectedVariant(variant.id)}
                      className={`relative flex min-h-[78px] flex-col items-center justify-center rounded-xl border-2 px-4 py-3 transition-all ${
                        isSelected
                          ? "border-[var(--brand)] bg-[var(--brand-50)] shadow-md"
                          : "border-[var(--border)] bg-white hover:border-[var(--brand-200)]"
                      }`}
                    >
                      <span className={`text-sm font-bold ${isSelected ? "text-[var(--brand)]" : "text-[var(--text-primary)]"}`}>
                        {variant.label}
                      </span>
                      <span className="text-micro text-[var(--text-muted)] mt-0.5">
                        ₹{variant.price.toLocaleString("en-IN")}
                        {variantDiscount > 0 && (
                          <span className="ml-1 rounded-full bg-[#E91E63] px-1.5 py-px text-tiny font-bold text-white">
                            -{variantDiscount}%
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Shade/Color Picker (Canva Style from Pic 3: Choose your backdrop shade) */}
          {product.hasShades && product.shades && product.shades.length > 0 && (
            <div id="shade-picker-section" className={`rounded-2xl border border-[#EDE7F6] bg-[#F5F2FC] p-4 transition-all shadow-xs ${shadeWarning ? "ring-2 ring-amber-400 p-4 bg-amber-50/30" : ""}`}>
              {shadeWarning && (
                <div className="mb-3 p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-caption font-bold text-amber-800 text-center">
                  ⚠️ Please select a paint shade or enter a color code before adding to cart
                </div>
              )}
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-body-sm font-extrabold text-[#150726]">
                  Choose your backdrop shade
                </span>
                <span className="text-body-sm font-black text-[#2D1B69] bg-[#F0ECF9] px-3 py-0.5 rounded-full border border-[#2D1B69]/10">
                  {selectedShade || (customColorCode ? `Code ${customColorCode}` : product.shades[0]?.name ?? "")}
                </span>
              </div>
              <ShadePicker
                shades={product.shades}
                selectedShade={selectedShade || product.shades[0]?.name || ""}
                onSelectShade={(s) => { setSelectedShade(s); setShadeWarning(false); }}
                customColorCode={customColorCode}
                onCustomColorCodeChange={(c) => { setCustomColorCode(c); setShadeWarning(false); }}
                onShadeHover={handleShadeHover}
                onShadeLeave={handleShadeLeave}
              />

              {/* Canva Pic 3: Product Exposure Button (Launches AI Room Visualizer) */}
              <div className="mt-4 pt-3.5 border-t border-[#EDE7F6]">
                <button
                  type="button"
                  onClick={() => setVisualizerOpen(true)}
                  className="group relative w-full overflow-hidden flex items-center justify-between px-4 py-3 rounded-xl bg-gradient-to-r from-[#2D1B69] via-[#4A2D8A] to-[#1E1245] hover:opacity-95 text-white text-body-sm font-black shadow-lg shadow-purple-900/20 active:scale-[0.98] transition-all cursor-pointer border border-white/20"
                >
                  <div className="flex items-center gap-2">
                    <div className="h-7 w-7 rounded-lg bg-white/10 flex items-center justify-center">
                      <Sparkles className="h-4 w-4 text-[#F8CB46]" />
                    </div>
                    <div className="text-left">
                      <p className="text-body-sm font-black leading-tight text-white">Product Exposure · AI Room Visualizer</p>
                      <p className="text-tiny font-medium text-white/70">Preview {selectedShade || "selected shade"} on real walls &amp; lighting</p>
                    </div>
                  </div>
                  <span className="flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-tiny font-bold text-white group-hover:bg-white/25 transition-colors">
                    Try Now <ChevronRight className="h-3.5 w-3.5 text-white" />
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Delivery status — location comes from login auto-fetch, no manual entry */}
          {deliveryPincode && !areaServiceable ? (
            <div className="rounded-xl border border-[#FECACA] bg-red-50 p-4">
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-red-500" />
                <span className="text-caption font-bold text-red-600">Not deliverable to {deliveryPincode}</span>
              </div>
              <p className="text-micro text-[#6B5B83] mt-1">We don&apos;t serve this area yet — this item is unavailable for your location. App users get notified when we launch nearby.</p>
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--border)] bg-white p-4">
              <div className="flex items-center gap-2">
                <Truck className="h-4 w-4 text-[var(--brand)]" />
                {deliveryPincode ? (
                  <span className="text-caption font-bold text-[#150726]">Delivering to {deliveryPincode}</span>
                ) : (
                  <span className="text-caption text-[var(--text-muted)]">Login to set your delivery location automatically</span>
                )}
              </div>
              <div className="mt-2.5 grid grid-cols-1 min-[380px]:grid-cols-2 gap-2">
                <div className="flex items-center gap-2 rounded-lg bg-[#F7F4FC] p-2">
                  <Truck className="h-4 w-4 text-[#7CB518]" />
                  <div>
                    <p className="text-tiny text-[#9B8CB5]">Express</p>
                    <p className="text-micro font-bold text-[#150726]">60 min</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 rounded-lg bg-[#F7F4FC] p-2">
                  <Clock className="h-4 w-4 text-[#00BCD4]" />
                  <div>
                    <p className="text-tiny text-[#9B8CB5]">Scheduled</p>
                    <p className="text-micro font-bold text-[#150726]">Tomorrow</p>
                  </div>
                </div>
              </div>
              {product.freeDelivery && (
                <div className="mt-2 flex items-center gap-1.5 text-micro text-[#7CB518] font-semibold">
                  <Truck className="h-3.5 w-3.5" /> Free delivery on this order
                </div>
              )}
            </div>
          )}

          {/* Quantity + Add to Cart */}
          <div className="space-y-3">
            <div className="flex items-center gap-4">
              <span className="text-sm font-medium text-[var(--text-primary)]">Quantity:</span>
              <QuantitySelector
                quantity={quantity}
                min={product.moq}
                max={Math.min(product.stockLevel, 999)}
                onChange={setQuantity}
              />
              <span className="text-xs text-[var(--text-muted)]">
                {outOfStock ? "Out of Stock" : displayStock > 100 ? "In Stock" : `Only ${displayStock} left`}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <Button
                onClick={handleAddToCart}
                className="btn-shine h-12 text-body-lg font-semibold"
                disabled={outOfStock || areaBlocked}
                title={outOfStock ? "Currently out of stock" : areaBlocked ? `Not deliverable to ${deliveryPincode}` : undefined}
              >
                {added ? (
                  <><CheckCircle2 className="h-5 w-5" /> Added</>
                ) : (
                  <><ShoppingCart className="h-5 w-5" /> Add to Cart</>
                )}
              </Button>
              <Button
                onClick={handleBuyNow}
                variant="secondary"
                className="btn-shine h-12 text-body-lg font-semibold"
                disabled={outOfStock || areaBlocked}
                title={outOfStock ? "Currently out of stock" : areaBlocked ? `Not deliverable to ${deliveryPincode}` : undefined}
              >
                <Zap className="h-5 w-5" /> Buy Now
              </Button>
              <Button onClick={() => { if (requireLogin()) setRfqOpen(true); }} variant="secondary" className="col-span-2 h-11 text-sm font-semibold" title="Request a competitive bulk quote from sellers">
                <MessageSquareQuote className="h-4 w-4" /> Request Quote for bulk order
              </Button>
            </div>

            {/* In-cart stepper — adjust without leaving the page */}
            {inCartQty > 0 && (
              <div className="flex items-center justify-between rounded-xl border border-[#DDD6EE] bg-white px-4 py-2.5">
                <span className="text-body-sm font-bold text-[#150726]">
                  In cart: <span className="tabular-nums">{inCartQty}</span>
                </span>
                <div className="stepper">
                  <button
                    onClick={() => product && stepDown(product.id, activeVariantId ?? undefined, chosenShadeColor)}
                    aria-label="Decrease quantity"
                  >
                    −
                  </button>
                  <span className="tabular-nums">{inCartQty}</span>
                  <button
                    onClick={() => product && tryAdd(product, 1, activeVariantId ?? undefined, chosenShadeColor)}
                    aria-label="Increase quantity"
                  >
                    +
                  </button>
                </div>
              </div>
            )}

            {!product.inStock && (
              <div className="rounded-xl border border-[#FECACA] bg-red-50 p-4">
                <div className="flex items-center gap-2 mb-2.5">
                  <Bell className="h-4 w-4 text-red-500" />
                  <span className="text-caption font-bold text-red-600">Currently out of stock</span>
                </div>
                {hasStockAlert ? (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-caption text-[#6B5B83]">You&apos;ll be notified when it&apos;s back.</span>
                    <button
                      onClick={() => {
                        removeStockAlert(product.id);
                        setStockNotifyAsked(false);
                      }}
                      className="text-micro font-bold text-red-500 hover:underline"
                    >
                      Cancel alert
                    </button>
                  </div>
                ) : stockNotifyAsked ? (
                  <div className="flex gap-2">
                    <input
                      type="email"
                      value={stockEmail}
                      onChange={(e) => setStockEmail(e.target.value)}
                      placeholder="you@email.com"
                      className="flex-1 px-3 py-2 rounded-lg border border-[#FECACA] text-caption focus:outline-none focus:border-red-400"
                    />
                    <button
                      onClick={() => {
                        if (stockEmail && stockEmail.includes("@")) {
                          addStockAlert(product.id, product.name, stockEmail);
                          notifyOrderEvent({
                            title: "Back-in-stock alert armed",
                            body: `We'll notify ${stockEmail} when "${product.name}" is back in stock.`,
                            type: "alert",
                          });
                          setStockNotifyAsked(false);
                        }
                      }}
                      disabled={!stockEmail?.includes("@")}
                      className="px-3 py-2 rounded-lg bg-red-500 text-white text-micro font-bold hover:bg-red-600 disabled:opacity-50 transition-colors"
                    >
                      Notify Me
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setStockNotifyAsked(true)}
                    className="flex items-center gap-1.5 text-caption font-bold text-red-600 hover:underline"
                  >
                    <Bell className="h-3.5 w-3.5" /> Notify me when back in stock
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Trust Badges */}
          <div className="grid grid-cols-3 gap-3">
            {[
              { icon: Shield, label: "100% Genuine", sub: "Products" },
              { icon: CreditCard, label: "Secure Payment", sub: "SSL Encrypted" },
              { icon: RotateCcw, label: "Easy Returns", sub: "7 Days" },
            ].map(({ icon: Icon, label, sub }) => (
              <div key={label} className="flex flex-col items-center gap-1 rounded-xl border border-[var(--border)] bg-white p-3 text-center">
                <Icon className="h-5 w-5 text-[var(--brand)]" />
                <span className="text-tiny font-bold text-[var(--text-primary)]">{label}</span>
                <span className="text-tiny text-[var(--text-muted)]">{sub}</span>
              </div>
            ))}
          </div>

          {/* Seller Info */}
          <div className="rounded-xl border border-[var(--border)] bg-white p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--green)]/10">
                <Store className="h-5 w-5 text-[var(--green)]" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[var(--text-primary)]">{product.seller.name}</p>
                <div className="flex items-center gap-2">
                  <StarRating rating={product.seller.rating} size="sm" showCount={false} />
                  <span className="text-xs text-[var(--text-muted)]">Seller rating: {product.seller.rating}/5</span>
                  {product.seller.isVerified && <Badge variant="success" className="text-tiny">Verified</Badge>}
                </div>
              </div>
            </div>
            {/* GST Invoice notice */}
            <div className="mt-3 flex items-center gap-2 rounded-lg bg-[var(--bg-subtle)] px-3 py-2">
              <CreditCard className="h-4 w-4 text-[var(--brand)]" />
              <span className="text-micro font-medium text-[var(--text-secondary)]">GST invoice available for all orders</span>
            </div>
          </div>
          </Reveal>
        </div>
      </div>

      {/* Mobile sticky add-to-cart bar — 2028 Cyber Glass dock */}
      <div className="dock-bar fixed left-0 right-0 z-40 glass-cyber-light border-t border-white/40 px-4 py-3 flex items-center gap-3 lg:hidden shadow-[0_-12px_32px_rgba(21,7,38,0.14)] backdrop-blur-xl" style={{ bottom: "max(12px, env(safe-area-inset-bottom))" }}>
        <div className="flex-1 min-w-0">
          <p className="text-micro font-bold text-[#6B5B83] uppercase tracking-wider">Total ({quantity} {quantity === 1 ? "item" : "items"})</p>
          <p className="text-body-lg font-black text-[#150726] tabular-nums leading-tight whitespace-nowrap">{formatINR(displayPrice * quantity)}</p>
        </div>
        <button
          onClick={handleAddToCart}
          disabled={outOfStock || areaBlocked}
          className="flex-1 h-12 rounded-2xl bg-gradient-to-r from-[#7CB518] to-[#5A8010] text-white text-body-sm font-black hover:scale-102 transition-all active:scale-95 shadow-[0_0_15px_rgba(124,181,24,0.35)] flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer border border-emerald-400/30"
        >
          {added ? (
            <><CheckCircle2 className="h-5 w-5" /> Added</>
          ) : (
            <><ShoppingCart className="h-5 w-5" /> Add to Cart</>
          )}
        </button>
        <button
          onClick={handleBuyNow}
          disabled={outOfStock || areaBlocked}
          className="flex-1 h-12 rounded-2xl bg-gradient-to-r from-[#2D1B69] to-[#150726] text-white text-body-sm font-black hover:scale-102 transition-all active:scale-95 shadow-[0_0_15px_rgba(45,27,105,0.35)] flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer border border-white/20"
        >
          <Zap className="h-5 w-5 text-[#F8CB46] fill-[#F8CB46]" /> Buy Now
        </button>
      </div>

      {/* Spatial sticky desktop buy bar — lifts on scroll, macro tilt */}
      {scrolled && product && !areaBlocked && (
        <div
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 hidden lg:flex items-center gap-3.5 rounded-2xl bg-[#0b0318]/90 backdrop-blur-xl border border-white/20 p-2.5 px-4 shadow-[0_24px_50px_rgba(21,7,38,0.6)] animate-slide-in-up max-w-4xl"
          style={{
            boxShadow: `0 20px 40px -10px rgba(0,0,0,0.5), 0 0 0 1px ${defaultAmbientAccentRef.current}40`,
          }}
        >
          {/* Thumbnail */}
          <div className="relative h-11 w-11 rounded-xl bg-white p-1 flex-shrink-0 shadow-sm overflow-hidden">
            {product.images[0] ? (
              <ImageGuard src={product.images[0]} alt={product.name} fill sizes="44px" className="object-contain p-0.5" />
            ) : (
              <Package className="h-full w-full text-stone-300" />
            )}
          </div>

          {/* Details */}
          <div className="min-w-0 max-w-[280px]">
            <p className="text-caption font-bold text-white truncate">{product.name}</p>
            <div className="flex items-center gap-1.5 mt-0.5">
              {activeVariant && (
                <span className="text-tiny font-semibold text-white/70 bg-white/10 px-1.5 py-px rounded">
                  {activeVariant.label}
                </span>
              )}
              {selectedShade && product.hasShades && (
                <span className="text-tiny font-bold text-[#F8CB46] bg-[#F8CB46]/10 px-1.5 py-px rounded border border-[#F8CB46]/20 truncate">
                  {selectedShade}
                </span>
              )}
              <span className="text-tiny text-[#7CB518] font-bold">⚡ 60-Min Dispatch</span>
            </div>
          </div>

          <span className="h-8 w-px bg-white/15" />

          {/* Price & Quantity Stepper */}
          <div className="flex items-center gap-3 flex-shrink-0">
            <div className="flex items-center rounded-xl bg-white/10 border border-white/15 p-0.5">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(product.moq || 1, q - 1))}
                className="h-8 w-8 rounded-lg flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 transition-colors"
                aria-label="Decrease quantity"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="w-8 text-center text-caption font-bold text-white tabular-nums">{quantity}</span>
              <button
                type="button"
                onClick={() => setQuantity((q) => (displayStock > 0 ? Math.min(q + 1, displayStock) : q))}
                className="h-8 w-8 rounded-lg flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 transition-colors"
                aria-label="Increase quantity"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="text-right">
              <p className="text-body-md font-black text-[#7CB518] tabular-nums whitespace-nowrap">
                {formatINR(displayPrice * quantity)}
              </p>
              <p className="text-tiny text-white/50">{displayUnit}</p>
            </div>
          </div>

          {/* Action CTAs */}
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={handleSpatialAdd}
              disabled={outOfStock || areaBlocked || added}
              className="h-10 px-4 rounded-xl bg-gradient-to-r from-[#7CB518] to-[#5A8010] text-white text-caption font-black flex items-center gap-1.5 hover:brightness-110 active:scale-95 transition-all shadow-[0_0_15px_rgba(124,181,24,0.35)] cursor-pointer disabled:opacity-40"
            >
              {added ? (
                <><CheckCircle2 className="h-4 w-4" /> Added</>
              ) : (
                <><ShoppingCart className="h-4 w-4" /> Add to Cart</>
              )}
            </button>
            <button
              onClick={handleBuyNow}
              disabled={outOfStock || areaBlocked}
              className="h-10 px-4 rounded-xl bg-gradient-to-r from-[#2D1B69] to-[#150726] border border-white/20 text-white text-caption font-black flex items-center gap-1.5 hover:bg-white/10 active:scale-95 transition-all cursor-pointer disabled:opacity-40"
            >
              <Zap className="h-3.5 w-3.5 text-[#F8CB46] fill-[#F8CB46]" /> Buy Now
            </button>
          </div>
        </div>
      )}

      {/* Out of stock substitutes */}
      <div className="mt-4">
        <OutOfStockSubstitutes product={product} />
      </div>

      {/* Tabs: Details, Specifications, Delivery */}
      <div className="mt-10">
        <div className="flex gap-0 border-b border-[var(--border)] overflow-x-auto scrollbar-hide snap-x">
          {([
            { key: "details", label: "Product Details" },
            { key: "specs", label: "Specifications" },
            { key: "delivery", label: "Delivery & Returns" },
          ] as const).map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`relative px-4 sm:px-6 py-3 text-sm font-semibold whitespace-nowrap snap-start transition-colors ${
                activeTab === tab.key ? "text-[var(--brand)]" : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              {tab.label}
              {activeTab === tab.key && (
                <span className="absolute bottom-0 left-0 right-0 h-[3px] bg-[var(--green)]" />
              )}
            </button>
          ))}
        </div>

        <div className="py-6">
          {activeTab === "details" && (
            <div className="max-w-3xl">
              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">{product.description}</p>
              <div className="mt-6">
                <h4 className="text-sm font-bold text-[var(--text-primary)] mb-3">Key Features</h4>
                <ul className="space-y-2">
                  {product.features.map((f) => (
                    <li key={f} className="flex items-start gap-2 text-sm text-[var(--text-secondary)]">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-500" />
                      {f}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {activeTab === "specs" && (
            <div className="max-w-3xl">
              <table className="w-full">
                <tbody>
                  {specs.map(([key, value], i) => (
                    <tr key={key} className={i % 2 === 0 ? "bg-[var(--bg-subtle)]/30" : ""}>
                      <td className="px-4 py-3 text-sm font-medium text-[var(--text-muted)] w-1/3">{key}</td>
                      <td className="px-4 py-3 text-sm text-[var(--text-primary)]">{value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === "delivery" && (
            <div className="max-w-3xl space-y-6">
              <div>
                <h4 className="text-sm font-bold text-[var(--text-primary)] mb-2">Delivery</h4>
                <ul className="space-y-2 text-sm text-[var(--text-secondary)]">
                  <li className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-500" /> Free delivery on orders above ₹5,000</li>
                  <li className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-500" /> Estimated delivery: {product.deliveryDays} business day{product.deliveryDays > 1 ? "s" : ""}</li>
                  <li className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-500" /> Same-day delivery available in select areas</li>
                </ul>
              </div>
              <div>
                <h4 className="text-sm font-bold text-[var(--text-primary)] mb-2">Returns</h4>
                <ul className="space-y-2 text-sm text-[var(--text-secondary)]">
                  <li className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-500" /> 7-day return policy for unused items</li>
                  <li className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-500" /> Full refund on defective products</li>
                  <li className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-500" /> GST invoice provided for all orders</li>
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Frequently Bought Together — God-Level 3D Spatial Bundle Rail */}
      {frequentlyBought.length > 0 && (
        <Reveal>
        <div className="mt-10 rounded-3xl bg-gradient-to-b from-[#F7F4FC] to-white border border-[#DDD6EE] p-3.5 sm:p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-title-md font-black text-[#150726]">Frequently Bought Together</h3>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#7CB518]/15 border border-[#7CB518]/30 px-2 py-0.5 text-tiny font-black text-[#5A8010] uppercase">
                  ⚡ Site Bundle
                </span>
              </div>
              <p className="text-micro text-[#6B5B83] mt-0.5">Compatible materials frequently ordered by contractors on the same delivery vehicle</p>
            </div>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
            {frequentlyBought.map((p) => {
              const pAccent = getCatAccent(p.categorySlug);
              return (
                <ProductCard3D key={p.id} accent={pAccent} className="h-full">
                  <div className="p-2.5 sm:p-3 flex flex-col flex-1 h-full justify-between">
                    <div>
                      <Link href={productLink(p)} className="group block product-image-wrap aspect-square rounded-xl p-2 shadow-sm">
                        <div className="product-image-enhanced">
                          <div className="product-image-shine" />
                          <ImageGuard src={p.images?.[0]} alt={p.name} fill sizes="(max-width: 640px) 45vw, 240px" draggable={false} className="object-contain p-1" />
                        </div>
                        {p.discount > 0 && (
                          <span className="absolute top-2 left-2 z-20 rounded-md bg-[#E91E63] text-white text-tiny font-black px-1.5 py-0.5 shadow-xs">
                            -{p.discount}%
                          </span>
                        )}
                      </Link>
                      {p.brand && (
                        <p className="mt-2.5 text-tiny font-black text-[#7CB518] uppercase tracking-wider truncate">
                          {p.brand}
                        </p>
                      )}
                      <Link href={productLink(p)}>
                        <div className="min-h-[32px] mt-0.5">
                          <p className="text-caption font-bold text-[#150726] line-clamp-2 hover:text-[#2D1B69] transition-colors leading-snug">
                            {p.name}
                          </p>
                        </div>
                      </Link>
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-[#DDD6EE]/60 flex items-center justify-between gap-1.5 min-w-0 w-full">
                      <div className="min-w-0 min-h-[34px] flex flex-col justify-start">
                        <p className="text-body-sm font-black text-[#150726] tabular-nums leading-tight whitespace-nowrap">
                          {formatINR(p.price)}
                        </p>
                        {p.mrp > p.price && (
                          <p className="text-tiny text-[#6B5B83] line-through tabular-nums leading-tight whitespace-nowrap">
                            {formatINR(p.mrp)}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          haptic("light");
                          tryAdd(p);
                        }}
                        className="h-7 px-2.5 sm:h-8 sm:px-3 shrink-0 rounded-lg bg-gradient-to-r from-[#7CB518] to-[#5A8010] text-white text-tiny font-black flex items-center gap-1 hover:brightness-110 active:scale-95 transition-all shadow-sm cursor-pointer whitespace-nowrap"
                        title="Add to order"
                      >
                        <Plus className="h-3 w-3" /> Add
                      </button>
                    </div>
                  </div>
                </ProductCard3D>
              );
            })}
          </div>
        </div>
        </Reveal>
      )}

      {/* Related Products */}
      {relatedProducts.length > 0 && (
        <Reveal>
        <div className="mt-10 mb-10">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-title-md font-bold text-[var(--text-primary)]">Similar Products in {product.category}</h3>
            <Link href={`/products?category=${product.categorySlug}`} className="text-caption font-medium text-[var(--brand)] hover:underline">
              View All →
            </Link>
          </div>
          <div className="flex gap-2.5 overflow-x-auto scrollbar-hide pb-1 snap-x sm:grid sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-6 sm:overflow-visible sm:gap-3">
            {relatedProducts.map((p) => (
              <Link key={p.id} href={productLink(p)} className="group w-[156px] shrink-0 snap-start rounded-xl border border-[var(--border)] bg-white p-2 sm:w-auto sm:p-3 transition-all hover:-translate-y-0.5 hover:shadow-md flex flex-col">
                <div className="product-image-wrap aspect-square rounded-lg p-1.5">
                  <div className="product-image-enhanced">
                    <div className="product-image-shine" />
                    <ImageGuard src={p.images?.[0]} alt={p.name} fill sizes="(max-width: 640px) 156px, 240px" draggable={false} className="object-contain p-1" />
                  </div>
                </div>
                <p className="mt-2 text-micro font-semibold text-[var(--brand)] truncate">{p.brand}</p>
                <div className="min-h-[28px]">
                  <p className="text-caption font-medium text-[var(--text-primary)] line-clamp-2">{p.name}</p>
                </div>
                <div className="mt-1 flex items-center gap-1">
                  <Star className="h-3 w-3 fill-[var(--cyan)] text-[var(--brand)]" />
                  <span className="text-tiny font-bold text-[var(--text-primary)]">{p.rating}</span>
                </div>
                <div className="mt-auto pt-1.5 min-h-[34px] flex flex-col justify-start min-w-0">
                  <p className="text-body-sm font-bold text-[var(--text-primary)] leading-tight tabular-nums whitespace-nowrap">{formatINR(p.price)}</p>
                  {p.mrp > p.price && (
                    <span className="text-tiny text-[var(--text-muted)] line-through leading-tight tabular-nums whitespace-nowrap">{formatINR(p.mrp)}</span>
                  )}
                </div>
              </Link>
            ))}
          </div>
        </div>
        </Reveal>
      )}

      <RFQModal
        open={rfqOpen}
        onClose={() => setRfqOpen(false)}
        productName={product.name}
        sku={product.sku || product.id}
      />

      <AiRoomVisualizer
        open={visualizerOpen}
        onClose={() => setVisualizerOpen(false)}
        product={product}
        initialShade={selectedShade}
        initialShadeColor={customColorCode || product.shades?.find((s) => s.name === selectedShade)?.code}
        selectedVariantId={activeVariantId}
      />
    </div>
  );
}
