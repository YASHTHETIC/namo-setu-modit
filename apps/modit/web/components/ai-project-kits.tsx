"use client";

import { useState, useMemo, useEffect } from "react";
import Image from "next/image";
import { thumbUrl } from "@/components/product-thumb";
import { Sparkles, Droplets, Paintbrush, Lightbulb, Grid3X3, Layers, Check, ShoppingCart, ArrowRight, X, CheckCircle2, ShieldCheck } from "lucide-react";
import { useCartStore } from "@/lib/cart-store";
import { useToast } from "@foundation/ui";
import { formatINR2 } from "@/lib/utils";
import { isPaintProduct } from "@/lib/pricing";
import { useModalBehavior } from "@/lib/use-modal-behavior";

import { useProducts, preloadStaticCatalog, type Product } from "@/lib/api-hooks";
import { resolveKitFromCatalog, findKitsByQuery, type ProjectKit, type ResolvedKit } from "@/lib/ai-kits-core";

const ICON_MAP = {
  Droplets,
  Paintbrush,
  Lightbulb,
  Grid3X3,
  Layers,
};

const PROMPT_CHIPS = [
  { label: "💧 Waterproofing", query: "waterproof" },
  { label: "🎨 Room Paint", query: "paint" },
  { label: "💡 False Ceiling", query: "ceiling lighting" },
  { label: "🧱 Wall Plaster", query: "plaster" },
  { label: "🪟 Tile Laying", query: "tile" },
];

export function AiProjectKitsSection() {
  const toast = useToast();
  const addItem = useCartStore((s) => s.addItem);
  const { data: liveProducts = [] } = useProducts({ page_size: 2000, slim: true });
  const [staticProducts, setStaticProducts] = useState<Product[]>([]);
  const catalog = useMemo(() => {
    const live = liveProducts as Product[];
    return staticProducts.length > 0 ? [...live, ...staticProducts] : live;
  }, [liveProducts, staticProducts]);
  useEffect(() => {
    let alive = true;
    const ric = typeof window !== "undefined"
      ? (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback
      : undefined;
    const load = () => {
      void preloadStaticCatalog().then((m) => {
        if (alive) setStaticProducts(m.products);
      });
    };
    if (typeof ric === "function") ric(load, { timeout: 6000 });
    else setTimeout(load, 4000);
    return () => { alive = false; };
  }, []);

  const [activeQuery, setActiveQuery] = useState("");
  const [selectedKit, setSelectedKit] = useState<ProjectKit | null>(null);
  useModalBehavior(Boolean(selectedKit), () => setSelectedKit(null));
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});
  const [kitQuantities, setKitQuantities] = useState<Record<string, number>>({});
  const [kitScale, setKitScale] = useState(1);
  const [addedSuccess, setAddedSuccess] = useState(false);

  // Resolved list of kits according to search
  const visibleKits = useMemo(() => {
    return findKitsByQuery(activeQuery);
  }, [activeQuery]);

  // When a kit is selected for modal customization
  const activeResolved = useMemo<ResolvedKit | null>(() => {
    if (!selectedKit) return null;
    return resolveKitFromCatalog(selectedKit, catalog);
  }, [selectedKit, catalog]);

  // Open modal and initialize checked states & default quantities
  const handleOpenKit = (kit: ProjectKit) => {
    const resolved = resolveKitFromCatalog(kit, catalog);
    const initialChecked: Record<string, boolean> = {};
    const initialQty: Record<string, number> = {};

    resolved.resolvedItems.forEach((item) => {
      initialChecked[item.product.id] = true;
      initialQty[item.product.id] = item.quantity;
    });

    setCheckedItems(initialChecked);
    setKitQuantities(initialQty);
    setKitScale(1);
    setAddedSuccess(false);
    setSelectedKit(kit);
  };

  // Scale the whole recipe up/down for bigger/smaller sites (from kit defaults).
  const applyKitScale = (factor: number) => {
    if (!activeResolved) return;
    const scaled: Record<string, number> = {};
    activeResolved.resolvedItems.forEach((item) => {
      scaled[item.product.id] = Math.max(1, Math.round(item.quantity * factor));
    });
    setKitQuantities(scaled);
    setKitScale(factor);
  };

  // Compute live subtotal inside the customization modal
  const modalLiveTotals = useMemo(() => {
    if (!activeResolved) return { total: 0, mrpTotal: 0, count: 0 };
    let total = 0;
    let mrpTotal = 0;
    let count = 0;

    activeResolved.resolvedItems.forEach((item) => {
      const pid = item.product.id;
      if (checkedItems[pid]) {
        const qty = kitQuantities[pid] ?? item.quantity;
        const mrp = item.product.mrp > item.product.price ? item.product.mrp : Math.round(item.product.price * 1.15);
        total += item.product.price * qty;
        mrpTotal += mrp * qty;
        count += 1;
      }
    });

    return { total, mrpTotal, count };
  }, [activeResolved, checkedItems, kitQuantities]);

  // 1-Click "Add Complete Kit to Cart"
  const handleAddKitToCart = () => {
    if (!activeResolved) return;

    let itemsAdded = 0;
    activeResolved.resolvedItems.forEach((item) => {
      const pid = item.product.id;
      if (checkedItems[pid]) {
        const qty = kitQuantities[pid] ?? item.quantity;
        const isPaint = isPaintProduct(item.product) || Boolean(item.product.hasShades);
        const shade = isPaint ? (item.product.shades?.[0]?.name || "Soft Lilac") : undefined;
        addItem(item.product, qty, undefined, shade);
        itemsAdded += 1;
      }
    });

    if (itemsAdded > 0) {
      setAddedSuccess(true);
      toast.success(
        "Project Kit Added to Cart",
        `${itemsAdded} items added. Ready for 60-min delivery.`
      );
      setTimeout(() => {
        setSelectedKit(null);
        setAddedSuccess(false);
      }, 1400);
    }
  };

  return (
    <section aria-label="Site Project Kits" className="w-full pt-4 pb-2 sm:pt-6 sm:pb-4">
      <div className="page-gutter mx-auto w-full max-w-[1600px] lg:w-[84vw] px-4 sm:px-6">
        {/* Section Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2.5 pb-3">
          <div>
            <h2 className="text-body-lg sm:text-title-md font-extrabold text-[#150726] tracking-tight">
              Site Project Kits
            </h2>
            <p className="text-caption text-[#9B8CB5] mt-0.5">
              Complete pre-calculated material bundles for your site.
            </p>
          </div>

          {/* Quick Category Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide py-1">
            <button
              type="button"
              onClick={() => setActiveQuery("")}
              className={`rounded-full px-3 py-1 text-tiny font-bold transition-all whitespace-nowrap cursor-pointer ${
                activeQuery === ""
                  ? "bg-[#2D1B69] text-white shadow-xs"
                  : "bg-[#F0ECF9] text-[#2D1B69] hover:bg-[#DDD6EE]"
              }`}
            >
              All Kits
            </button>
            {PROMPT_CHIPS.map((chip) => {
              const active = activeQuery === chip.query;
              return (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => setActiveQuery(active ? "" : chip.query)}
                  className={`rounded-full px-3 py-1 text-tiny font-bold transition-all whitespace-nowrap cursor-pointer ${
                    active
                      ? "bg-[#2D1B69] text-white shadow-xs"
                      : "bg-[#F0ECF9] text-[#2D1B69] hover:bg-[#DDD6EE]"
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Kits Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {visibleKits.map((kit) => {
            const Icon = ICON_MAP[kit.iconName] ?? Sparkles;
            const resolved = resolveKitFromCatalog(kit, catalog);

            return (
              <div
                key={kit.id}
                className="card-2028 card-3d-inner transform-3d group relative flex flex-col rounded-3xl border border-[#E8E0F7] bg-white p-[18px] shadow-[0_4px_16px_rgba(26,10,51,0.05)] transition-all duration-300 hover:border-[#7CB518]/60 hover:shadow-[0_20px_40px_-10px_rgba(45,27,105,0.2),0_0_15px_-3px_rgba(124,181,24,0.25)] hover:-translate-y-1.5 overflow-hidden"
              >
                {/* 2028 Specular Sheen */}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-transparent via-white/35 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
                {/* Header Row */}
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="flex h-9 w-9 items-center justify-center rounded-xl flex-shrink-0 shadow-xs"
                      style={{ background: `${kit.accentColor}1A`, border: `1.5px solid ${kit.accentColor}4D` }}
                    >
                      <Icon className="h-[18px] w-[18px]" style={{ color: kit.accentColor }} />
                    </span>
                    <div>
                      <span className="text-micro font-black tracking-wider uppercase text-[#9B8CB5]">
                        {kit.tag}
                      </span>
                      <h3 className="text-body-sm font-extrabold text-[#150726] leading-tight line-clamp-1">
                        {kit.title}
                      </h3>
                    </div>
                  </div>
                  <span className="rounded-full bg-[#F0ECF9] px-2 py-0.5 text-micro font-extrabold text-[#2D1B69]">
                    {kit.badge}
                  </span>
                </div>

                {/* Items Visual Stack */}
                <div className="my-2.5 flex items-center justify-between rounded-xl bg-[#F7F4FC] px-3 py-2 layer-3d-pop">
                  <div className="flex items-center -space-x-2 overflow-hidden py-0.5">
                    {resolved.resolvedItems.map((item) => (
                      <div
                        key={item.product.id}
                        className="product-thumb-blend relative h-11 w-11 rounded-full bg-[#F8F6FC] border border-[#DDD6EE] p-1 shadow-2xs shrink-0 overflow-hidden"
                        title={`${item.product.name} (${item.quantity}×)`}
                      >
                        {item.product.images?.[0] ? (
                          <Image
                            src={thumbUrl(item.product.images[0])}
                            alt={item.product.name}
                            fill
                            sizes="44px"
                            loading="lazy"
                            decoding="async"
                            className="object-contain p-0.5"
                          />
                        ) : (
                          <div className="h-full w-full flex items-center justify-center bg-[#F0ECF9] rounded-full text-micro text-[#2D1B69]">
                            {item.quantity}×
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="text-right">
                    <span className="text-micro font-extrabold text-[#2D1B69] block">
                      {resolved.resolvedItems.length} Verified Items
                    </span>
                  </div>
                </div>

                {/* Footer / Price & Action */}
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-title-sm font-black text-[#150726] tabular-nums">
                        {formatINR2(resolved.totalBundlePrice)}
                      </span>
                      {resolved.totalMrp > resolved.totalBundlePrice && (
                        <span className="text-caption text-[#9B8CB5] line-through tabular-nums">
                          {formatINR2(resolved.totalMrp)}
                        </span>
                      )}
                    </div>
                    {resolved.savings > 0 && (
                      <span className="text-micro font-bold text-[#7CB518]">
                        Save {formatINR2(resolved.savings)} ({resolved.savingsPct}% off)
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleOpenKit(kit)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#7CB518] hover:bg-[#6A9C14] px-3.5 py-2 text-caption font-black text-white shadow-xs transition-all active:scale-95 cursor-pointer"
                  >
                    <span>View Kit</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Interactive Blinkit-Style Kit Customizer Modal */}
      {selectedKit && activeResolved && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ai-kit-modal-title"
          className="fixed inset-0 z-modal flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setSelectedKit(null)}
        >
          <div
            className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-white p-5 sm:p-6 shadow-2xl animate-[scaleIn_0.2s_ease-out] max-h-[88dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between pb-3 border-b border-[#F0ECF9]">
              <div>
                <div className="inline-flex items-center gap-1 rounded bg-[#2D1B69] px-2 py-0.5 text-micro font-black text-[#F8CB46] mb-1">
                  <Sparkles className="h-3 w-3 text-[#F8CB46]" />
                  <span>AI VERIFIED SITE RECIPE</span>
                </div>
                <h3 id="ai-kit-modal-title" className="text-body-md sm:text-title-sm font-extrabold text-[#150726]">
                  {selectedKit.title}
                </h3>
                <p className="text-micro text-[#9B8CB5] mt-0.5">
                  {selectedKit.coverage} · {selectedKit.estimatedTime}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedKit(null)}
                aria-label="Close kit modal"
                className="rounded-full p-1.5 text-[#9B8CB5] hover:bg-[#F0ECF9] hover:text-[#150726] transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Project-size scaler — scales the whole recipe from kit defaults */}
            <div className="mt-3 flex items-center gap-1.5 flex-wrap">
              <span className="text-micro font-black text-[#6B5B83] uppercase tracking-wider mr-1">
                Project size
              </span>
              {[0.5, 1, 2, 3].map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => applyKitScale(f)}
                  aria-pressed={kitScale === f}
                  className={`px-3 py-1.5 rounded-lg text-tiny font-black transition-all cursor-pointer ${
                    kitScale === f
                      ? "bg-[#2D1B69] text-white shadow-md scale-105"
                      : "bg-[#F0ECF9] text-[#2D1B69] hover:bg-[#DDD6EE]"
                  }`}
                >
                  ×{f}
                </button>
              ))}
              <span className="text-tiny font-semibold text-[#9B8CB5]">
                {kitScale === 1 ? "Standard kit coverage" : `Quantities scaled ×${kitScale} from kit defaults`}
              </span>
            </div>

            {/* Checklist of Items */}
            <div className="py-3 space-y-2.5">
              <p className="text-micro font-bold text-[#6B5B83] uppercase tracking-wider">
                Uncheck items you already have at your site:
              </p>

              {activeResolved.resolvedItems.map((item) => {
                const pid = item.product.id;
                const isChecked = checkedItems[pid] ?? true;
                const qty = kitQuantities[pid] ?? item.quantity;

                return (
                  <div
                    key={pid}
                    onClick={() => setCheckedItems((prev) => ({ ...prev, [pid]: !prev[pid] }))}
                    className={`flex items-center gap-3 p-3 rounded-xl border transition-all cursor-pointer ${
                      isChecked
                        ? "border-[#2D1B69]/30 bg-[#F8F6FC]"
                        : "border-[#DDD6EE] bg-white opacity-60"
                    }`}
                  >
                    {/* Checkbox */}
                    <div
                      className={`h-5 w-5 rounded-md flex items-center justify-center flex-shrink-0 transition-colors ${
                        isChecked ? "bg-[#7CB518] text-white" : "border-2 border-[#DDD6EE]"
                      }`}
                    >
                      {isChecked && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                    </div>

                    {/* Thumbnail */}
                    <div className="product-thumb-blend relative h-12 w-12 rounded-lg bg-[#F8F6FC] border border-[#DDD6EE] p-1 flex-shrink-0 overflow-hidden">
                      {item.product.images?.[0] ? (
                        <Image
                          src={thumbUrl(item.product.images[0])}
                          alt={item.product.name}
                          fill
                          sizes="48px"
                          loading="lazy"
                          decoding="async"
                          className="object-contain p-0.5"
                        />
                      ) : (
                        <div className="h-full w-full bg-[#F0ECF9] rounded flex items-center justify-center text-micro text-[#2D1B69]">
                          Item
                        </div>
                      )}
                    </div>

                    {/* Info */}
                    <div className="flex-1 min-w-0">
                      <span className="text-tiny font-bold uppercase tracking-wider text-[#7CB518]">
                        {item.role}
                      </span>
                      <p className="text-caption font-bold text-[#150726] truncate">
                        {item.product.name}
                      </p>
                      <p className="text-micro text-[#9B8CB5]">
                        {formatINR2(item.product.price)} / unit
                      </p>
                    </div>

                    {/* Stepper & Price */}
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {isChecked && (
                        <div
                          className="flex items-center rounded-lg border border-[#DDD6EE] bg-white overflow-hidden shadow-2xs"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => setKitQuantities((prev) => ({ ...prev, [pid]: Math.max(1, (prev[pid] ?? item.quantity) - 1) }))}
                            className="px-2 py-0.5 text-caption font-bold text-[#2D1B69] hover:bg-[#F0ECF9] active:scale-90 transition-all cursor-pointer"
                            aria-label="Decrease quantity"
                          >
                            −
                          </button>
                          <span className="px-1.5 text-micro font-bold tabular-nums text-[#150726] min-w-[18px] text-center">
                            {qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => setKitQuantities((prev) => ({ ...prev, [pid]: (prev[pid] ?? item.quantity) + 1 }))}
                            className="px-2 py-0.5 text-caption font-bold text-[#2D1B69] hover:bg-[#F0ECF9] active:scale-90 transition-all cursor-pointer"
                            aria-label="Increase quantity"
                          >
                            +
                          </button>
                        </div>
                      )}
                      <div className="text-right min-w-[64px]">
                        <p className="text-body-sm font-extrabold text-[#150726] tabular-nums">
                          {formatINR2(item.product.price * qty)}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Modal Bottom CTA Bar */}
            <div className="pt-3 border-t border-[#F0ECF9]">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <span className="text-micro text-[#9B8CB5] block">Kit Bundle Total ({modalLiveTotals.count} items):</span>
                  <div className="flex items-baseline gap-2">
                    <span className="text-title-md font-black text-[#2D1B69]">
                      {formatINR2(modalLiveTotals.total)}
                    </span>
                    {modalLiveTotals.mrpTotal > modalLiveTotals.total && (
                      <span className="text-caption text-[#9B8CB5] line-through">
                        {formatINR2(modalLiveTotals.mrpTotal)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="text-right text-micro text-[#7CB518] font-bold flex items-center gap-1">
                  <ShieldCheck className="h-4 w-4" />
                  <span>Verified 60-min delivery</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleAddKitToCart}
                disabled={modalLiveTotals.count === 0 || addedSuccess}
                className="w-full flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-[#7CB518] hover:bg-[#6A9C14] text-white text-body-sm font-black shadow-lg shadow-green-500/25 active:scale-98 transition-all cursor-pointer disabled:opacity-50"
              >
                {addedSuccess ? (
                  <>
                    <CheckCircle2 className="h-5 w-5 text-white" />
                    <span>Added to Your Cart!</span>
                  </>
                ) : (
                  <>
                    <ShoppingCart className="h-5 w-5" />
                    <span>Add Complete Kit to Cart ({formatINR2(modalLiveTotals.total)})</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
