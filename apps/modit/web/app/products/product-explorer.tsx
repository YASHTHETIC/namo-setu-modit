"use client";

import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import Image from "next/image";
import { thumbUrl } from "@/components/product-thumb";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { productLink, formatINR } from "@/lib/utils";
import { Suspense } from "react";
import { Search, Grid3X3, List, SlidersHorizontal, Star, X, ChevronDown, ChevronRight, Package, ShoppingCart, Heart, GitCompareArrows, Tag, CheckCircle2 } from "lucide-react";
import { DeliveryBadge } from "@/lib/modit-ui";
import { Reveal } from "@/components/reveal";
import { ReplaceBadge } from "@/components/fx";
import { useCartStore } from "@/lib/cart-store";
import { useWishlistToggle } from "@/lib/use-wishlist-toggle";
import { useCompareToggle } from "@/lib/use-compare-toggle";
import { useProducts, useCategories, type Product } from "@/lib/api-hooks";
import { useSubCategories } from "@/lib/modit-api";
import { useDisplayProducts } from "@/lib/pricing";

import { usePullToRefresh } from "@/lib/use-pull-to-refresh";
import { useLongPress } from "@/lib/use-long-press";
import { haptic } from "@/lib/haptics";
import { PullRefreshIndicator } from "@/components/pull-refresh-indicator";
import { ProductCard3D } from "@/components/product-card-3d";
import { useModalBehavior } from "@/lib/use-modal-behavior";

type SortOption = "relevance" | "price-asc" | "price-desc" | "rating" | "discount" | "newest";
type ViewMode = "grid" | "list";

const CATEGORY_COLORS: Record<string, { bg: string; text: string; accent: string; border: string; light: string; icon: string }> = {
  cement:   { bg: "linear-gradient(135deg, #F0ECF9, #E8E0F7)", text: "#2D1B69", accent: "#7CB518", border: "#C9B8E8", light: "#F5F2FC", icon: "bg-purple-100 text-purple-700" },
  painting: { bg: "linear-gradient(135deg, #F0F9E8, #F0F9E8)", text: "#5a8010", accent: "#7CB518", border: "#C5E1A5", light: "#F0F9E8", icon: "bg-green-100 text-green-700" },
  lighting: { bg: "linear-gradient(135deg, #E0F7FA, #F0FCFD)", text: "#00838F", accent: "#00BCD4", border: "#B2EBF2", light: "#F0F9E8", icon: "bg-cyan-100 text-cyan-700" },
  tiling:   { bg: "linear-gradient(135deg, #FCE4EC, #F8BBD0)", text: "#AD1457", accent: "#E91E63", border: "#F48FB1", light: "#FFF0F3", icon: "bg-pink-100 text-pink-700" },
};

function getCatColor(slug: string) {
  return CATEGORY_COLORS[slug] || CATEGORY_COLORS.cement;
}

// Slug-tolerant compare: server slugs occasionally differ in case or
// padding ("Cement" vs "cement"). Normalize both sides so filters and
// counts can never silently diverge on a data mismatch.
function normSlug(s: string | null | undefined) {
  return (s ?? "").trim().toLowerCase();
}

/** Thin gradient bar under the viewport top; fills as the catalog scrolls. */
function ScrollProgress() {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const onScroll = () => {
      const el = document.documentElement;
      const max = el.scrollHeight - el.clientHeight;
      setProgress(max > 8 ? Math.min(1, Math.max(0, el.scrollTop / max)) : 0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <div
      className={`scroll-progress${progress > 0.004 ? " is-active" : ""}`}
      style={{ transform: `scaleX(${progress})` }}
      aria-hidden="true"
    />
  );
}

function ProductsContent() {
  const searchParams = useSearchParams();
  const addItem = useCartStore((s) => s.addItem);

  const [search, setSearch] = useState(searchParams.get("search") || searchParams.get("q") || "");
  const [selectedCategory, setSelectedCategory] = useState(searchParams.get("category") || "");
  const [selectedSub, setSelectedSub] = useState(searchParams.get("sub") || "");
  const [selectedBrands, setSelectedBrands] = useState<string[]>(
    (searchParams.get("brands") || "").split(",").filter(Boolean)
  );
  const [priceRange, setPriceRange] = useState<[number, number]>(() => {
    const [min = 0, max = 100000] = (searchParams.get("price") || "").split("-").map(Number);
    return min >= 0 && max > 0 && max >= min ? [min, max] : [0, 100000];
  });
  const [minRating, setMinRating] = useState(Number(searchParams.get("rating")) || 0);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sort, setSort] = useState<SortOption>((searchParams.get("sort") as SortOption) || "relevance");

  // Single source of truth: ONE unfiltered catalog fetch. Category, brand,
  // price, rating and stock all filter client-side below, so the sidebar
  // counts and the grid can never disagree (two queries could resolve at
  // different times / different data and show 0s next to live results).
  // 499 rows ≈ 50KB — trivial for one cached query.
  const { data: apiProducts = [], didYouMean, refetch } = useProducts({
    search: search || undefined,
    page_size: 2000,
    slim: true,
  });
  // Typo tolerance: the API may have corrected the query ("brwn" -> "brown bread").
  // Match client-side filters against the corrected terms so those items survive.
  const effectiveSearch = didYouMean ?? search;
  const { data: apiCategories = [] } = useCategories();
  const rawProducts = apiProducts as Product[];
  // Admin overrides + active sale applied; hidden products dropped
  const products = useDisplayProducts(rawProducts);
  // Counts come from the SAME array the grid filters — impossible to diverge.
  const countProducts = products;
  const categories = apiCategories as { id?: string; name: string; slug: string; description: string; icon: string; productCount: number; subCategories: { name: string; slug: string; productCount: number }[] }[];

  // URL → state: any navigation carrying filter params (home cards, search,
  // shared links) lands in state exactly once, from one effect.
  useEffect(() => {
    setSelectedCategory(searchParams.get("category") || "");
    setSearch(searchParams.get("search") || searchParams.get("q") || "");
    setSelectedSub(searchParams.get("sub") || "");
    const brands = searchParams.get("brands");
    setSelectedBrands(brands ? brands.split(",").filter(Boolean) : []);
    const [min = 0, max = 100000] = (searchParams.get("price") || "").split("-").map(Number);
    setPriceRange(min >= 0 && max > 0 && max >= min ? [min, max] : [0, 100000]);
    setMinRating(Number(searchParams.get("rating")) || 0);
    const urlSort = searchParams.get("sort") as SortOption;
    setSort(urlSort || "relevance");
  }, [searchParams]);
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [showFilters] = useState(true);
  const [showMobileFilter, setShowMobileFilter] = useState(false);

  // Subcategory belongs to its category — reset on real category switches,
  // but never on first mount (deep links may carry a category+sub pair).
  const prevCategory = useRef<string | null>(null);
  useEffect(() => {
    if (prevCategory.current !== null && prevCategory.current !== selectedCategory) {
      setSelectedSub("");
    }
    prevCategory.current = selectedCategory;
  }, [selectedCategory]);

  // Filter sheet behavior: shared ref-counted scroll lock + Escape close.
  useModalBehavior(showMobileFilter, () => setShowMobileFilter(false));

  // State → URL (debounced, replaceState — no router round-trip, no refresh):
  // filtered views become address-bar real and shareable.
  useEffect(() => {
    const t = setTimeout(() => {
      const desired = new URLSearchParams(window.location.search);
      const setIf = (key: string, value: string) => {
        if (value) desired.set(key, value);
        else desired.delete(key);
      };
      setIf("search", search);
      setIf("category", selectedCategory);
      setIf("sub", selectedSub);
      setIf("brands", selectedBrands.length > 0 ? selectedBrands.join(",") : "");
      setIf(
        "price",
        priceRange[0] > 0 || priceRange[1] < 100000 ? `${priceRange[0]}-${priceRange[1]}` : ""
      );
      setIf("rating", minRating > 0 ? String(minRating) : "");
      setIf("sort", sort !== "relevance" ? sort : "");
      const next = `${window.location.pathname}${[...desired.keys()].length > 0 ? `?${desired}` : ""}`;
      const current = `${window.location.pathname}${window.location.search}`;
      if (next !== current) window.history.replaceState(null, "", next);
    }, 350);
    return () => clearTimeout(t);
  }, [search, selectedCategory, selectedSub, selectedBrands, priceRange, minRating, sort]);

  const allBrands = useMemo(() => {
    const brandSet = new Set(products.map((p) => p.brand).filter(Boolean) as string[]);
    return Array.from(brandSet).sort();
  }, [products]);

  const filteredProducts = useMemo(() => {
    let result = [...products];

    if (search) {
      const q = (effectiveSearch || "").toLowerCase();
      result = result.filter(
        (p) =>
          (p.name ?? "").toLowerCase().includes(q) ||
          (p.brand ?? "").toLowerCase().includes(q) ||
          (p.category ?? "").toLowerCase().includes(q) ||
          (p.tags ?? []).some((t) => (t ?? "").toLowerCase().includes(q))
      );
    }

    // Slug-tolerant compare: server slugs occasionally differ in case or
    // padding ("Cement" vs "cement"). Normalize both sides so the filter
    // can never silently empty the grid on a data mismatch.
    if (selectedCategory) {
      const want = normSlug(selectedCategory);
      result = result.filter((p) => normSlug(p.categorySlug) === want);
    }
    if (selectedSub) {
      const wantSub = normSlug(selectedSub);
      result = result.filter((p) => normSlug(p.subCategorySlug) === wantSub);
    }

    if (selectedBrands.length > 0) {
      result = result.filter((p) => selectedBrands.includes(p.brand || ""));
    }

    result = result.filter((p) => (p.price ?? 0) >= priceRange[0] && (p.price ?? 0) <= priceRange[1]);

    if (minRating > 0) {
      result = result.filter((p) => (p.rating ?? 0) >= minRating);
    }

    if (inStockOnly) {
      result = result.filter((p) => p.inStock);
    }

    switch (sort) {
      case "price-asc":
        result.sort((a, b) => (a.price ?? 0) - (b.price ?? 0));
        break;
      case "price-desc":
        result.sort((a, b) => (b.price ?? 0) - (a.price ?? 0));
        break;
      case "rating":
        result.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
        break;
      case "discount":
        result.sort((a, b) => (b.discount ?? 0) - (a.discount ?? 0));
        break;
    }

    return result;
  }, [products, search, effectiveSearch, selectedCategory, selectedSub, selectedBrands, priceRange, minRating, inStockOnly, sort]);

  // Incremental rendering: the merged catalog can hold 1,100+ items and
  // rendering every card at once costs seconds of SSR and multi-MB HTML.
  // Render a window with infinite scroll; result COUNTS still reflect the
  // full filtered set, so the header and sidebar never lie.
  const PAGE_SIZE = 36;
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [isLoadingBatch, setIsLoadingBatch] = useState(false);
  const visibleProducts = useMemo(
    () => filteredProducts.slice(0, visibleCount),
    [filteredProducts, visibleCount]
  );
  const hasMoreProducts = filteredProducts.length > visibleCount;
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  // Preserve loaded batch across Back/Return from a product page so the
  // list height never collapses and triggers a scroll jump; still reset
  // to PAGE_SIZE when the user actually changes filters.
  const filterSig = [
    search, effectiveSearch, selectedCategory, selectedSub,
    selectedBrands.join(","), priceRange[0], priceRange[1],
    minRating, inStockOnly, sort,
  ].join("|");
  const lastFilterSigRef = useRef<string | null>(null);
  useEffect(() => {
    const key = `modit_products_visible:${filterSig}`;
    if (lastFilterSigRef.current === null) {
      lastFilterSigRef.current = filterSig;
      try {
        const saved = Number(sessionStorage.getItem(key) || 0);
        if (saved > PAGE_SIZE) {
          setVisibleCount(saved);
          return;
        }
      } catch { /* ignore storage errors */ }
      setVisibleCount(PAGE_SIZE);
      return;
    }
    if (lastFilterSigRef.current !== filterSig) {
      lastFilterSigRef.current = filterSig;
      setVisibleCount(PAGE_SIZE);
      try { sessionStorage.removeItem(key); } catch { /* ignore */ }
    }
  }, [filterSig]);

  const showMoreProducts = useCallback(() => {
    if (isLoadingBatch) return;
    setIsLoadingBatch(true);
    setVisibleCount((c) => {
      const next = Math.min(c + PAGE_SIZE, filteredProducts.length);
      try { sessionStorage.setItem(`modit_products_visible:${filterSig}`, String(next)); } catch { /* ignore */ }
      return next;
    });
    setIsLoadingBatch(false);
  }, [filteredProducts.length, isLoadingBatch, filterSig]);

  useEffect(() => {
    if (!hasMoreProducts || isLoadingBatch) return;
    const el = loadMoreRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          showMoreProducts();
        }
      },
      { rootMargin: "900px 0px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMoreProducts, isLoadingBatch, showMoreProducts]);

  // Cursor spotlight: ONE delegated listener writes --mx/--my on whichever
  // .card-spotlight is under the pointer (no per-card listeners).
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onMove = (e: PointerEvent) => {
      const card = (e.target as HTMLElement | null)?.closest?.(".card-spotlight") as HTMLElement | null;
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${e.clientX - r.left}px`);
      card.style.setProperty("--my", `${e.clientY - r.top}px`);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  // Native-app pull-to-refresh (coarse pointers only): reload the catalog
  // from the top edge. The hook self-gates on pointer type, so desktop is
  // untouched.
  const { pull, refreshing } = usePullToRefresh(() => refetch());

  const scrollToTop = useCallback(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const toggleBrand = useCallback((brand: string) => {
    setSelectedBrands((prev) =>
      prev.includes(brand) ? prev.filter((b) => b !== brand) : [...prev, brand]
    );
  }, []);

  const clearFilters = useCallback(() => {
    setSearch("");
    setSelectedCategory("");
    setSelectedSub("");
    setSelectedBrands([]);
    setPriceRange([0, 100000]);
    setMinRating(0);
    setInStockOnly(false);
  }, []);

  const hasActiveFilters = search || selectedCategory || selectedSub || selectedBrands.length > 0 || priceRange[0] > 0 || priceRange[1] < 100000 || minRating > 0 || inStockOnly;

  const catColor = selectedCategory ? getCatColor(selectedCategory) : null;

  // Subcategories of the active category (static embeds first, server lookup second).
  const activeCategory = categories.find((c: any) => c.slug === selectedCategory) as any;
  const { data: serverSubs = [] } = useSubCategories(activeCategory?.id);
  const subList = (
    activeCategory?.subCategories?.length > 0
      ? activeCategory.subCategories
      : (serverSubs as any[]).filter((s) => s.category_id === activeCategory?.id)
  ) as { name: string; slug: string }[];
  // Only offer sub-filters that actually match live rows — the catalog may
  // carry no sub-category assignments (then every pill would read 0 and
  // clicking one would empty the grid).
  const activeHasSubs = selectedCategory
    ? countProducts.some((p) => normSlug(p.categorySlug) === normSlug(selectedCategory) && p.subCategorySlug)
    : false;

  return (
    <div
      className="mx-auto max-w-[1400px] px-4 py-4 sm:px-6"
      style={{
        background: selectedCategory
          ? `linear-gradient(180deg, ${catColor!.light} 0%, ${catColor!.bg.match(/#[A-Fa-f0-9]+/)?.[0] || '#FFFBF5'}33 200px, #FFFBF5 500px)`
          : 'linear-gradient(180deg, #FFFBF5 0%, #FFFBF5 200px, #FFFBF5 500px)',
        minHeight: '100dvh',
      }}
    >
      <ScrollProgress />
      <PullRefreshIndicator pull={pull} refreshing={refreshing} />
      {/* Breadcrumb — the page's H1 lives here: category name when filtered,
          otherwise "Products" (matches generateMetadata). */}
      <div className="mb-4 flex items-center gap-2 text-xs text-[var(--text-muted)]">
        <Link href="/" className="hover:text-[var(--brand)] transition-colors">Home</Link>
        <ChevronRight className="h-3 w-3" />
        {selectedCategory ? (
          <>
            <span className="font-medium text-[var(--text-primary)]">Products</span>
            <ChevronRight className="h-3 w-3" />
            <h1 className="font-bold" style={{ color: catColor?.accent }}>
              {categories.find((c) => c.slug === selectedCategory)?.name}
            </h1>
          </>
        ) : (
          <h1 className="font-medium text-[var(--text-primary)]">Products</h1>
        )}
        {search && (
          <>
            <ChevronRight className="h-3 w-3" />
            <span className="font-medium text-[var(--text-muted)]">&ldquo;{search}&rdquo;</span>
          </>
        )}
      </div>

      <div className="flex gap-6">
        {/* Sidebar Filters */}
        {showFilters && (
          <aside className="hidden w-64 shrink-0 lg:block">
            <Reveal direction="none">
            <div
              className="sticky top-24 space-y-0 overflow-hidden rounded-2xl border border-[#DDD6EE] bg-white shadow-[0_2px_12px_rgba(0,0,0,0.06)]"
            >
              {/* Sidebar Header */}
              <div className="px-5 py-4 border-b border-[#DDD6EE] bg-[#F8F6FC]">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-[#2D1B69]" />
                  <h3 className="text-sm font-black text-[#150726]">Filters</h3>
                  {hasActiveFilters && (
                    <span
                      className="ml-auto rounded-full px-2 py-0.5 text-tiny font-bold text-white"
                      style={{ background: catColor?.accent || '#2D1B69' }}
                    >
                      Active
                    </span>
                  )}
                </div>
              </div>

              <div className="p-5 space-y-5">
                {/* Search in results */}
                <div>
                  <h3 className="mb-2 text-micro font-black uppercase tracking-wider text-[#2D1B69]">Search</h3>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9B8CB5]" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search in results..."
                      className="h-10 w-full rounded-xl border border-[#DDD6EE] bg-white pl-9 pr-3 text-xs font-medium focus:outline-none focus:ring-2 transition-all text-[#150726] focus:border-[#2D1B69] focus:ring-[#2D1B69]/10"
                    />
                  </div>
                </div>

                {/* Category */}
                <div>
                  <h3 className="mb-2 text-micro font-black uppercase tracking-wider text-[#2D1B69]">Category</h3>
                  <div className="space-y-1 max-h-[320px] overflow-y-auto pr-1 thin-scroll">
                    <button
                      onClick={() => setSelectedCategory("")}
                      className="flex items-center w-full rounded-xl px-3 py-2.5 text-left text-xs font-bold transition-all"
                      style={
                        !selectedCategory
                          ? { background: catColor?.bg || 'linear-gradient(135deg, #FED7AA, #FFFBF5)', color: catColor?.accent || '#2D1B69', border: `1px solid ${catColor?.border || '#FED7AA'}`, boxShadow: `0 2px 8px ${catColor?.accent || '#2D1B69'}15` }
                          : { color: 'var(--text-secondary)' }
                      }
                    >
                      <span className="w-2 h-2 rounded-full mr-2" style={{ background: catColor?.accent || '#2D1B69' }} />
                      All Categories
                    </button>
                    {categories
                      .map((cat) => ({
                        cat,
                        count: countProducts.filter((p) => normSlug(p.categorySlug) === normSlug(cat.slug)).length,
                      }))
                      // Hide dead categories (zero live products) so the
                      // sidebar never offers empty aisles — except the one
                      // currently selected, which stays for context.
                      .filter(({ cat, count }) => count > 0 || selectedCategory === cat.slug)
                      .map(({ cat, count }) => {
                      const cc = getCatColor(cat.slug);
                      const isActive = selectedCategory === cat.slug;
                      return (
                        <button
                          key={cat.slug}
                          onClick={() => setSelectedCategory(cat.slug)}
                          className="flex items-center w-full rounded-xl px-3 py-2.5 text-left text-xs transition-all"
                          style={
                            isActive
                              ? { background: cc.bg, color: cc.text, fontWeight: 700, border: `1px solid ${cc.border}`, boxShadow: `0 2px 8px ${cc.accent}15` }
                              : { color: 'var(--text-secondary)', fontWeight: 500 }
                          }
                        >
                          <span
                            className="w-2 h-2 rounded-full mr-2 flex-shrink-0"
                            style={{ background: cc.accent, opacity: isActive ? 1 : 0.4 }}
                          />
                          <span className="flex-1">{cat.name}</span>
                          <span
                            className="rounded-full px-1.5 py-0.5 text-tiny font-bold"
                            style={{
                              background: isActive ? `${cc.accent}18` : 'rgba(0,0,0,0.04)',
                              color: isActive ? cc.accent : 'var(--text-muted)',
                            }}
                          >
                            {count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Subcategories — clone ProductListPage left rail: the
                    active category's options, sticky with the sidebar.
                    Mobile keeps the pills row instead. Hidden while no
                    live row carries a sub-category (see activeHasSubs). */}
                {selectedCategory && activeHasSubs && subList.length > 0 && (
                  <div>
                    <h3 className="mb-2 text-micro font-black uppercase tracking-wider text-[#2D1B69]">
                      {categories.find((c) => c.slug === selectedCategory)?.name ?? "Subcategories"}
                    </h3>
                    <div className="space-y-1 max-h-[280px] overflow-y-auto pr-1 thin-scroll">
                      <button
                        onClick={() => setSelectedSub("")}
                        className="flex items-center w-full rounded-xl px-3 py-2 text-left text-xs transition-all"
                        style={
                          !selectedSub
                            ? { background: "#2D1B69", color: "#FFFFFF", fontWeight: 700 }
                            : { color: "var(--text-secondary)", fontWeight: 500 }
                        }
                      >
                        <span className="flex-1">All {categories.find((c) => c.slug === selectedCategory)?.name}</span>
                      </button>
                      {subList.map((s) => {
                        const active = selectedSub === s.slug;
                        const subCount = countProducts.filter((p) => normSlug(p.subCategorySlug) === normSlug(s.slug)).length;
                        return (
                          <button
                            key={s.slug}
                            onClick={() => setSelectedSub(active ? "" : s.slug)}
                            className="flex items-center w-full rounded-xl px-3 py-2 text-left text-xs transition-all"
                            style={
                              active
                                ? { background: "#2D1B69", color: "#FFFFFF", fontWeight: 700 }
                                : { color: "var(--text-secondary)", fontWeight: 500 }
                            }
                          >
                            <span className="flex-1">{s.name}</span>
                            <span
                              className="rounded-full px-1.5 py-0.5 text-tiny font-bold"
                              style={{
                                background: active ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.04)",
                                color: active ? "#FFFFFF" : "var(--text-muted)",
                              }}
                            >
                              {subCount}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Price Range */}
                <div>
                  <h3 className="mb-2 text-micro font-black uppercase tracking-wider text-[#2D1B69]">Price Range</h3>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      aria-label="Minimum price"
                      value={priceRange[0]}
                      onChange={(e) => setPriceRange([Number(e.target.value), priceRange[1]])}
                      className="h-9 w-full rounded-lg border border-[#DDD6EE] bg-white px-2.5 text-xs font-medium focus:outline-none focus:ring-2 transition-all focus:border-[#2D1B69] focus:ring-[#2D1B69]/10"
                      placeholder="Min"
                    />
                    <span className="text-tiny font-bold text-[var(--text-muted)]">TO</span>
                    <input
                      type="number"
                      aria-label="Maximum price"
                      value={priceRange[1]}
                      onChange={(e) => setPriceRange([priceRange[0], Number(e.target.value)])}
                      className="h-9 w-full rounded-lg border border-[#DDD6EE] bg-white px-2.5 text-xs font-medium focus:outline-none focus:ring-2 transition-all focus:border-[#2D1B69] focus:ring-[#2D1B69]/10"
                      placeholder="Max"
                    />
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {[
                      { label: "Under ₹100", range: [0, 100] as [number, number] },
                      { label: "₹100-500", range: [100, 500] as [number, number] },
                      { label: "₹500-5K", range: [500, 5000] as [number, number] },
                      { label: "₹5K-50K", range: [5000, 50000] as [number, number] },
                      { label: "₹50K+", range: [50000, 100000] as [number, number] },
                    ].map((preset) => {
                      const isActive = priceRange[0] === preset.range[0] && priceRange[1] === preset.range[1];
                      return (
                        <button
                          key={preset.label}
                          onClick={() => setPriceRange(preset.range)}
                          className="rounded-full px-2.5 py-1 text-tiny font-bold transition-all border"
                          style={
                            isActive
                              ? { background: catColor?.bg || '#FED7AA', color: catColor?.accent || '#2D1B69', borderColor: catColor?.border || '#FED7AA', boxShadow: `0 1px 4px ${catColor?.accent || '#2D1B69'}12` }
                              : { background: 'white', color: 'var(--text-muted)', borderColor: '#F0EBE3' }
                          }
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Brands */}
                <div>
                  <h3 className="mb-2 text-micro font-black uppercase tracking-wider text-[#2D1B69]">Brand</h3>
                  <div className="max-h-48 space-y-1 overflow-y-auto pr-1">
                    {allBrands.map((brand) => {
                      const isSelected = selectedBrands.includes(brand);
                      return (
                        <label key={brand} onClick={() => toggleBrand(brand)} className="flex items-center gap-2.5 cursor-pointer rounded-lg px-2 py-1.5 transition-all hover:bg-white/80">
                          <div
                            className="h-4 w-4 rounded border-2 flex items-center justify-center transition-all flex-shrink-0"
                            style={{
                              borderColor: isSelected ? (catColor?.accent || '#2D1B69') : '#D1D5DB',
                              background: isSelected ? (catColor?.accent || '#2D1B69') : 'white',
                            }}
                          >
                            {isSelected && (
                              <svg className="h-2.5 w-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                              </svg>
                            )}
                          </div>
                          <span className={`text-xs ${isSelected ? 'font-bold' : 'font-medium'}`} style={{ color: isSelected ? (catColor?.accent || '#2D1B69') : 'var(--text-secondary)' }}>
                            {brand}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Rating */}
                <div>
                  <h3 className="mb-2 text-micro font-black uppercase tracking-wider text-[#2D1B69]">Minimum Rating</h3>
                  <div className="space-y-1">
                    {[4, 3, 2, 1].map((r) => {
                      const isActive = minRating === r;
                      return (
                        <button
                          key={r}
                          onClick={() => setMinRating(minRating === r ? 0 : r)}
                          className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs transition-all w-full"
                          style={
                            isActive
                              ? { background: catColor?.bg || '#FED7AA', color: catColor?.accent || '#2D1B69', fontWeight: 700, border: `1px solid ${catColor?.border || '#FED7AA'}` }
                              : { color: 'var(--text-secondary)' }
                          }
                        >
                          <div className="flex">
                            {[1, 2, 3, 4, 5].map((s) => (
                              <Star key={s} className={`h-3 w-3 ${s <= r ? "" : "fill-gray-200 text-gray-200"}`} style={s <= r ? { fill: catColor?.accent || '#2D1B69', color: catColor?.accent || '#2D1B69' } : {}} />
                            ))}
                          </div>
                          <span>& Up</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* In Stock */}
                <button
                  type="button"
                  role="switch"
                  aria-checked={inStockOnly}
                  aria-label="In Stock Only"
                  className="w-full text-left flex items-center gap-2.5 cursor-pointer rounded-xl px-3 py-2.5 transition-all"
                  style={{
                    background: inStockOnly ? 'linear-gradient(135deg, #ECFDF5, #D1FAE5)' : 'transparent',
                    border: inStockOnly ? '1px solid #A7F3D0' : '1px solid transparent',
                  }}
                  onClick={() => setInStockOnly(!inStockOnly)}
                >
                  <span
                    className="h-4 w-4 rounded border-2 flex items-center justify-center transition-all flex-shrink-0"
                    style={{
                      borderColor: inStockOnly ? '#059669' : '#D1D5DB',
                      background: inStockOnly ? '#059669' : 'white',
                    }}
                  >
                    {inStockOnly && (
                      <svg className="h-2.5 w-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                    )}
                  </span>
                  <span className={`text-xs ${inStockOnly ? 'font-bold text-emerald-700' : 'font-medium text-[var(--text-secondary)]'}`}>
                    In Stock Only
                  </span>
                </button>

                {/* Clear */}
                {hasActiveFilters && (
                  <button
                    onClick={clearFilters}
                    className="w-full rounded-xl py-2.5 text-xs font-black transition-all border-2 border-dashed border-[#DDD6EE] text-[#E91E63] bg-[#FCE4EC] hover:bg-[#F8BBD0]"
                  >
                    Clear All Filters
                  </button>
                )}
              </div>
            </div>
            </Reveal>
          </aside>
        )}

        {/* Main Content */}
        <div className="flex-1 min-w-0">
          {/* Blinkit-exact search results headline */}
          {search && (
            <div className="mb-3 px-1">
              <h2 className="text-body-lg sm:text-title-sm font-extrabold text-[#150726] tracking-tight">
                Showing results for &ldquo;{search}&rdquo;
              </h2>
            </div>
          )}

          {/* Sort Bar */}
          <Reveal direction="none">
          <div
            className="mb-2.5 flex flex-wrap items-center justify-between gap-y-1.5 rounded-2xl border px-3 py-2 sm:px-4 sm:py-2.5"
            style={{
              borderColor: catColor?.border || '#E5DCF3',
              background: 'white',
              boxShadow: '0 1px 2px rgba(26,10,51,0.04), 0 8px 24px -16px rgba(45,27,105,0.18)',
            }}
          >
            <div className="flex items-center gap-3">
              <button
                onClick={() => setShowMobileFilter(true)}
                className="relative flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-all lg:hidden border-[#C9B8E8] bg-[#F0ECF9] text-[#2D1B69] hover:bg-[#E8E0F7]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" /> Filters
                {hasActiveFilters && (
                  <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#7CB518] ring-2 ring-white shadow-[0_0_6px_#7CB518]" />
                )}
              </button>
              <p className="text-sm text-[var(--text-secondary)]">
                <span className="font-black text-[var(--text-primary)]">{filteredProducts.length}</span> results
                {search && (
                  <> for <span className="font-bold" style={{ color: catColor?.accent || '#2D1B69' }}>&ldquo;{search}&rdquo;</span></>
                )}
              </p>
            </div>

            <div className="flex items-center gap-3">
              <select
                aria-label="Sort products"
                value={sort}
                onChange={(e) => setSort(e.target.value as SortOption)}
                className="rounded-xl border bg-white px-3 py-2 text-xs font-bold focus:outline-none focus:ring-2 transition-all border-[#DDD6EE] text-[var(--text-secondary)] focus:border-[#2D1B69] focus:ring-[#2D1B69]/10"
              >
                <option value="relevance">Relevance</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
                <option value="rating">Customer Rating</option>
                <option value="discount">Discount</option>
              </select>

              <div className="hidden items-center overflow-hidden rounded-xl border bg-white sm:flex border-[#DDD6EE]">
                <button
                  type="button"
                  aria-label="Grid view"
                  aria-pressed={viewMode === "grid"}
                  onClick={() => setViewMode("grid")}
                  className="p-2 transition-all"
                  style={{
                    background: viewMode === 'grid' ? '#F0ECF9' : 'white',
                    color: viewMode === 'grid' ? '#2D1B69' : 'var(--text-muted)',
                  }}
                >
                  <Grid3X3 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="List view"
                  aria-pressed={viewMode === "list"}
                  onClick={() => setViewMode("list")}
                  className="p-2 transition-all"
                  style={{
                    background: viewMode === 'list' ? '#F0ECF9' : 'white',
                    color: viewMode === 'list' ? '#2D1B69' : 'var(--text-muted)',
                  }}
                >
                  <List className="h-4 w-4" />
                </button>
              </div>

            </div>
          </div>
          </Reveal>

          {/* Subcategory pills — only for the active category, and only
              when live rows actually carry sub-categories */}
          {selectedCategory && activeHasSubs && subList.length > 0 && (
            <div className="mb-2.5 flex gap-1.5 overflow-x-auto scrollbar-hide pb-1">
              <button
                onClick={() => setSelectedSub("")}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold border transition-all ${
                  !selectedSub
                    ? "bg-[#2D1B69] text-white border-[#2D1B69]"
                    : "border-[#DDD6EE] bg-white text-[#6B5B83] hover:border-[#2D1B69]"
                }`}
              >
                All
              </button>
              {subList.map((s) => (
                <button
                  key={s.slug}
                  onClick={() => setSelectedSub(selectedSub === s.slug ? "" : s.slug)}
                  className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold border transition-all duration-200 active:scale-95 whitespace-nowrap ${
                    selectedSub === s.slug
                      ? "bg-[#2D1B69] text-white border-[#2D1B69] shadow-[0_2px_8px_-1px_rgba(45,27,105,0.45)]"
                      : "border-[#E5DCF3] bg-white text-[#6B5B83] hover:border-[#2D1B69] hover:shadow-[0_2px_6px_-2px_rgba(45,27,105,0.25)]"
                  }`}
                >
                  {s.name}
                </button>
              ))}
            </div>
          )}

          {/* Active Filters */}
          {hasActiveFilters && (
            <div className="mb-2.5 flex flex-wrap gap-1.5">
              {selectedCategory && (
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold border shadow-sm"
                  style={{
                    background: catColor?.bg,
                    color: catColor?.text,
                    borderColor: catColor?.border,
                  }}
                >
                  {categories.find((c) => c.slug === selectedCategory)?.name}
                  <button onClick={() => setSelectedCategory("")} className="ml-0.5 rounded-full p-0.5 hover:bg-white/60 transition-colors">
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
              {selectedBrands.map((b) => (
                <span
                  key={b}
                  className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold border shadow-sm"
                  style={{
                    background: catColor?.bg || '#FED7AA',
                    color: catColor?.text || '#9A3412',
                    borderColor: catColor?.border || '#FED7AA',
                  }}
                >
                  {b}
                  <button onClick={() => toggleBrand(b)} className="ml-0.5 rounded-full p-0.5 hover:bg-white/60 transition-colors">
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
              {inStockOnly && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-emerald-50 to-green-50 px-3.5 py-1.5 text-xs font-bold text-emerald-700 border border-emerald-200 shadow-sm">
                  In Stock
                  <button onClick={() => setInStockOnly(false)} className="ml-0.5 rounded-full p-0.5 hover:bg-emerald-100/60 transition-colors">
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
              {minRating > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3.5 py-1.5 text-xs font-bold text-amber-700 border border-amber-200 shadow-sm">
                  <Star className="h-3 w-3" fill="#E8A800" color="#E8A800" /> {minRating}+
                  <button onClick={() => setMinRating(0)} className="ml-0.5 rounded-full p-0.5 hover:bg-amber-100/60 transition-colors">
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
              {(priceRange[0] > 0 || priceRange[1] < 100000) && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-purple-50 px-3.5 py-1.5 text-xs font-bold text-[#2D1B69] border border-[#E5DCF3] shadow-sm">
                  ₹{Math.min(priceRange[0], priceRange[1]).toLocaleString("en-IN")}–{priceRange[1].toLocaleString("en-IN")}
                  <button onClick={() => setPriceRange([0, 100000])} className="ml-0.5 rounded-full p-0.5 hover:bg-white/60 transition-colors">
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
              {search && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-bold text-[#2D1B69] border border-[#DDD6EE] shadow-sm">
                  &ldquo;{search}&rdquo;
                  <button onClick={() => setSearch("")} className="ml-0.5 rounded-full p-0.5 hover:bg-[#F0ECF9] transition-colors">
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
              {hasActiveFilters && (
                <button onClick={clearFilters} className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-black text-[#E91E63] border border-[#F48FB1]/60 bg-white shadow-sm hover:bg-[#FCE4EC] transition-all">
                  Clear all
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          )}

          {/* Product Grid/List */}
          {didYouMean && search && (
            <p className="mb-3 text-sm text-[var(--text-muted)]">
              No exact matches for &ldquo;{search}&rdquo; — showing results for{" "}
              <span className="font-bold text-[#2D1B69]">&ldquo;{didYouMean}&rdquo;</span>
            </p>
          )}
          {filteredProducts.length === 0 ? (
            <div
              className="flex flex-col items-center justify-center py-20 text-center rounded-2xl border border-[#DDD6EE]"
              style={{
                background: 'white',
                boxShadow: '0 2px 12px rgba(26,10,51,0.04)',
              }}
            >
              <div
                className="mb-5 flex h-20 w-20 items-center justify-center rounded-3xl bg-[#F0ECF9]"
              >
                <Package className="h-10 w-10 text-[#9B8CB5]" />
              </div>
              <h3 className="text-lg font-black text-[var(--text-primary)]">No products found</h3>
              <p className="mt-2 text-sm text-[var(--text-muted)] max-w-xs">Try adjusting your filters or search terms to find what you&apos;re looking for</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {["Cement", "Asian Paints", "Tiles", "Lighting"].map((term) => (
                  <button
                    key={term}
                    onClick={() => { setSearch(term); setSelectedCategory(""); }}
                    className="rounded-full border border-[#DDD6EE] bg-white px-3.5 py-1.5 text-xs font-bold text-[#2D1B69] hover:border-[#7CB518] hover:bg-[#F0F9E8] transition-all"
                  >
                    {term}
                  </button>
                ))}
              </div>
              <button
                onClick={clearFilters}
                className="mt-5 rounded-xl px-6 py-3 text-xs font-black text-white transition-all shadow-lg hover:shadow-xl hover:-translate-y-0.5 bg-[#2D1B69] hover:bg-[#1E1245]"
              >
                Clear All Filters
              </button>
            </div>
          ) : (
            <>
              {/* Mobile: Blinkit-style compact 2-column grid */}
              <div className="product-grid grid grid-cols-2 min-[500px]:grid-cols-3 gap-2 sm:hidden">
                {visibleProducts.map((product, idx) => (
                  <MobileProductCard key={product.id} product={product} eager={idx < 12} />
                ))}
              </div>
              {/* Tablet / desktop: respects grid/list view mode */}
              <div className="hidden sm:block">
                {viewMode === "grid" ? (
                  <div className="product-grid grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 sm:gap-3">
                    {visibleProducts.map((product, idx) => (
                      <ProductCard key={product.id} product={product} onAddToCart={addItem} eager={idx < 12} />
                    ))}
                  </div>
                ) : (
                  <div className="space-y-4">
                    {visibleProducts.map((product, idx) => (
                      <ProductListCard key={product.id} product={product} onAddToCart={addItem} eager={idx < 12} />
                    ))}
                  </div>
                )}
              </div>
              {/* Infinite-scroll sentinel + manual fallback + Progress HUD */}
              {hasMoreProducts && (
                <div ref={loadMoreRef} className="mt-8 mb-6 flex flex-col items-center gap-4">
                  {/* Catalog Progress HUD */}
                  <div className="flex flex-col items-center gap-2 w-full max-w-sm px-4">
                    <div className="flex items-center justify-between w-full text-tiny font-bold text-[#6B5B83]">
                      <span>
                        Showing <strong className="text-[#2D1B69] font-black">{visibleProducts.length}</strong> of{" "}
                        <strong className="text-[#2D1B69] font-black">{filteredProducts.length}</strong> materials
                      </span>
                      <span className="text-[#7CB518] font-black">
                        {Math.round((visibleProducts.length / filteredProducts.length) * 100)}%
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-[#EDE7F6] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#2D1B69] via-[#4A2D8A] to-[#7CB518] transition-all duration-500 ease-out"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round((visibleProducts.length / filteredProducts.length) * 100)
                          )}%`,
                        }}
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={showMoreProducts}
                    disabled={isLoadingBatch}
                    className="group relative flex min-w-[280px] items-center justify-center gap-2.5 rounded-2xl border border-[#2D1B69]/15 bg-white px-6 py-3 text-sm font-bold text-[#2D1B69] shadow-xs transition-all hover:border-[#7CB518] hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-60 cursor-pointer"
                  >
                    {isLoadingBatch ? (
                      <>
                        <span className="h-4 w-4 rounded-full border-2 border-[#2D1B69] border-t-transparent animate-spin" />
                        <span>Loading materials…</span>
                      </>
                    ) : (
                      <>
                        <span>Load Next {Math.min(PAGE_SIZE, filteredProducts.length - visibleCount)} Materials</span>
                        <span className="rounded-full bg-[#F0ECF9] px-2 py-0.5 text-tiny font-extrabold text-[#2D1B69] group-hover:bg-[#7CB518] group-hover:text-white transition-colors">
                          {filteredProducts.length - visibleCount} left
                        </span>
                      </>
                    )}
                  </button>
                  <p className="text-micro font-medium text-[#9B8CB5] flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#7CB518]" />
                    Scroll down to auto-load or click button above
                  </p>
                </div>
              )}

              {/* End-of-catalog milestone */}
              {!hasMoreProducts && filteredProducts.length > PAGE_SIZE && (
                <div className="mt-10 mb-6 flex flex-col items-center gap-3 text-center">
                  <div className="w-full max-w-sm px-4">
                    <div className="w-full h-1.5 rounded-full bg-[#7CB518]" />
                  </div>
                  <div className="rounded-2xl border border-[#EDE7F6] bg-gradient-to-br from-[#F5F2FC] to-white px-6 py-4 shadow-xs flex flex-col sm:flex-row items-center gap-3">
                    <div className="flex items-center gap-2 text-sm font-extrabold text-[#2D1B69]">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#7CB518] text-white text-xs font-black">
                        ✓
                      </span>
                      <span>You’ve viewed all {filteredProducts.length} verified materials</span>
                    </div>
                    <button
                      type="button"
                      onClick={scrollToTop}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#2D1B69]/15 bg-white px-3.5 py-1.5 text-tiny font-bold text-[#2D1B69] hover:bg-[#F0ECF9] transition-all cursor-pointer shadow-2xs"
                    >
                      Back to top ↑
                    </button>
                  </div>
                </div>
              )}

              {/* Floating Back-to-Top pill when scrolled down */}
              {visibleCount > PAGE_SIZE && (
                <button
                  type="button"
                  onClick={scrollToTop}
                  className="fixed bottom-20 right-4 z-30 sm:bottom-8 sm:right-8 flex items-center gap-1.5 rounded-full border border-[#2D1B69]/15 bg-white/90 backdrop-blur-md px-3.5 py-2 text-tiny font-extrabold text-[#2D1B69] shadow-lg hover:shadow-xl hover:-translate-y-0.5 active:translate-y-0 transition-all cursor-pointer"
                  aria-label="Back to top"
                >
                  <span>↑ Top</span>
                  <span className="text-micro text-[#6B5B83]">
                    ({visibleProducts.length}/{filteredProducts.length})
                  </span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Mobile Filter Bottom Sheet */}
      {showMobileFilter && (
        <div className="fixed inset-0 z-modal lg:hidden" role="dialog" aria-modal="true" aria-label="Filter products">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setShowMobileFilter(false)} />
          <div className="absolute bottom-0 left-0 right-0 max-h-[85dvh] bg-white rounded-t-3xl shadow-2xl overflow-hidden flex flex-col animate-slide-in-up">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E8E0F7]">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-[#2D1B69]" />
                <span className="text-body-md font-bold text-[#150726]">Filters</span>
                {hasActiveFilters && <span className="rounded-full px-2 py-0.5 bg-[#2D1B69] text-tiny font-bold text-white">Active</span>}
              </div>
              <button onClick={() => setShowMobileFilter(false)} className="p-2 rounded-full hover:bg-[#F0ECF9] transition-colors">
                <X className="h-5 w-5 text-[#9B8CB5]" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-5">
              {/* Search */}
              <div>
                <h3 className="mb-2 text-micro font-black uppercase tracking-wider text-[#2D1B69]">Search</h3>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9B8CB5]" />
                  <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search in results..." className="h-10 w-full rounded-xl border border-[#DDD6EE] bg-white pl-9 pr-3 text-xs font-medium focus:outline-none focus:ring-2 transition-all text-[#150726] focus:border-[#2D1B69] focus:ring-[#2D1B69]/10" />
                </div>
              </div>

              {/* Category */}
              <div>
                <h3 className="mb-2 text-micro font-black uppercase tracking-wider text-[#2D1B69]">Category</h3>
                <div className="flex flex-wrap gap-2">
                  <button onClick={() => setSelectedCategory("")} className={`rounded-full px-3 py-1.5 text-micro font-bold transition-all border ${!selectedCategory ? "bg-[#2D1B69] text-white border-[#2D1B69]" : "bg-white text-[#9B8CB5] border-[#E8E0F7]"}`}>
                    All
                  </button>
                  {categories.map((cat) => (
                    <button key={cat.slug} onClick={() => setSelectedCategory(cat.slug)} className={`rounded-full px-3 py-1.5 text-micro font-bold transition-all border ${selectedCategory === cat.slug ? "bg-[#2D1B69] text-white border-[#2D1B69]" : "bg-white text-[#9B8CB5] border-[#E8E0F7]"}`}>
                      {cat.name.split("\n")[0]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Price */}
              <div>
                <h3 className="mb-2 text-micro font-black uppercase tracking-wider text-[#2D1B69]">Price Range</h3>
                <div className="flex flex-wrap gap-2">
                  {[
                    { label: "Under ₹100", range: [0, 100] as [number, number] },
                    { label: "₹100-500", range: [100, 500] as [number, number] },
                    { label: "₹500-5K", range: [500, 5000] as [number, number] },
                    { label: "₹5K-50K", range: [5000, 50000] as [number, number] },
                    { label: "₹50K+", range: [50000, 100000] as [number, number] },
                  ].map((preset) => {
                    const isActive = priceRange[0] === preset.range[0] && priceRange[1] === preset.range[1];
                    return (
                      <button key={preset.label} onClick={() => setPriceRange(preset.range)} className={`rounded-full px-3 py-1.5 text-micro font-bold transition-all border ${isActive ? "bg-[#2D1B69] text-white border-[#2D1B69]" : "bg-white text-[#9B8CB5] border-[#E8E0F7]"}`}>
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Brands */}
              <div>
                <h3 className="mb-2 text-micro font-black uppercase tracking-wider text-[#2D1B69]">Brand</h3>
                <div className="max-h-40 overflow-y-auto space-y-1">
                  {allBrands.map((brand) => {
                    const isSelected = selectedBrands.includes(brand);
                    return (
                      <label key={brand} onClick={() => toggleBrand(brand)} className="flex items-center gap-2.5 cursor-pointer rounded-lg px-2 py-1.5 transition-all hover:bg-[#F0ECF9]">
                        <div className="h-4 w-4 rounded border-2 flex items-center justify-center transition-all flex-shrink-0" style={{ borderColor: isSelected ? "#2D1B69" : "#D1D5DB", background: isSelected ? "#2D1B69" : "white" }}>
                          {isSelected && <svg className="h-2.5 w-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>}
                        </div>
                        <span className={`text-xs ${isSelected ? "font-bold text-[#2D1B69]" : "font-medium text-[#9B8CB5]"}`}>{brand}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Rating */}
              <div>
                <h3 className="mb-2 text-micro font-black uppercase tracking-wider text-[#2D1B69]">Minimum Rating</h3>
                <div className="flex flex-wrap gap-2">
                  {[4, 3, 2, 1].map((r) => (
                    <button key={r} onClick={() => setMinRating(minRating === r ? 0 : r)} className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-micro font-bold transition-all border ${minRating === r ? "bg-[#2D1B69] text-white border-[#2D1B69]" : "bg-white text-[#9B8CB5] border-[#E8E0F7]"}`}>
                      <Star className="h-3 w-3" style={minRating === r ? { fill: "white", color: "white" } : { fill: "#E8A800", color: "#E8A800" }} /> {r}+
                    </button>
                  ))}
                </div>
              </div>

              {/* In Stock */}
              <button
                type="button"
                role="switch"
                aria-checked={inStockOnly}
                aria-label="In Stock Only"
                className="flex items-center gap-2.5 cursor-pointer"
                onClick={() => setInStockOnly(!inStockOnly)}
              >
                <span className="h-5 w-5 rounded border-2 flex items-center justify-center transition-all" style={{ borderColor: inStockOnly ? "#7CB518" : "#D1D5DB", background: inStockOnly ? "#7CB518" : "white" }}>
                  {inStockOnly && <svg className="h-3 w-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>}
                </span>
                <span className={`text-xs font-bold ${inStockOnly ? "text-[#7CB518]" : "text-[#9B8CB5]"}`}>In Stock Only</span>
              </button>
            </div>

            {/* Footer */}
            <div className="border-t border-[#E8E0F7] px-5 py-3 flex gap-3">
              {hasActiveFilters && (
                <button onClick={clearFilters} className="flex-1 h-11 rounded-xl border-2 border-[#E8E0F7] text-caption font-bold text-[#E91E63] bg-white hover:bg-[#FCE4EC] transition-all">
                  Clear All
                </button>
              )}
              <button onClick={() => setShowMobileFilter(false)} className="flex-1 h-11 rounded-xl bg-[#2D1B69] text-white text-caption font-bold hover:bg-[#150726] transition-all shadow-lg shadow-purple-500/20">
                Show {filteredProducts.length} Results
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import { VariantOptionsModal, optionsLabel } from "@/components/variant-options-modal";
import { MobileProductCard } from "@/components/mobile-product-card";
import { useAddToCart } from "@/lib/use-add-to-cart";
import { usePincode } from "@/lib/pincode-context";
import { isServiceablePin } from "@/lib/serviceability";

function useAreaBlocked() {
  const { pincode } = usePincode();
  return Boolean(pincode) && !isServiceablePin(pincode);
}

/** Compare toggle for grid-positioned cards (pill, top-right like the heart
 *  in list mode). Unpersisted via the shared comparison store, which drives
 *  the ComparisonBar and /compare page. */
function GridCompareButton({ product }: { product: Product }) {
  const { comparing, canAdd, toggle } = useCompareToggle(product);
  const handleCompare = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!comparing && !canAdd) return;
    toggle();
  };
  return (
    <button
      onClick={handleCompare}
      disabled={!comparing && !canAdd}
      className="absolute top-1.5 right-1.5 z-20 flex h-7 w-7 items-center justify-center rounded-full transition-all disabled:opacity-40"
      style={{
        background: comparing ? '#2D1B69' : 'rgba(255,255,255,0.92)',
        boxShadow: '0 1px 4px rgba(0,0,0,0.14)',
      }}
      title={comparing ? "Remove from Compare" : canAdd ? "Add to Compare" : "Compare is full (4 products)"}
    >
      <GitCompareArrows className={`h-3.5 w-3.5 ${comparing ? "text-white" : "text-gray-500"}`} />
    </button>
  );
}

function ProductCard({ product, eager = false }: { product: Product; onAddToCart: (p: Product, qty?: number) => void; eager?: boolean }) {
  const [added, setAdded] = useState(false);
  const tryAdd = useAddToCart();
  const blocked = useAreaBlocked();
  const [optionsOpen, setOptionsOpen] = useState(false);
  const catColor = getCatColor(product.categorySlug);
  const savingsPercent = product.mrp > product.price ? Math.round(((product.mrp - product.price) / product.mrp) * 100) : 0;
  const optLabel = optionsLabel(product);

  // Long-press (touch/pen only) wishlists the product with a heart burst —
  // the hidden gesture power users expect from native apps.
  const { wishlisted, toggle: toggleWishlist } = useWishlistToggle(product);
  const [burst, setBurst] = useState(0);
  const longPress = useLongPress(() => {
    haptic(wishlisted ? "light" : "success");
    toggleWishlist();
    setBurst((b) => b + 1);
  });

  const handleAdd = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (blocked) return;
    if (optLabel) {
      setOptionsOpen(true);
      return;
    }
    if (!tryAdd(product)) return;
    setAdded(true);
    setTimeout(() => setAdded(false), 2000);
  };

  return (
    <ProductCard3D accent={catColor.accent}>
      <div
        {...longPress}
        className="card-lift card-spotlight group relative rounded-2xl bg-white overflow-hidden h-full flex flex-col"
        style={{
          border: '1px solid #DDD6EE',
          boxShadow: '0 1px 3px rgba(26,10,51,0.04)',
        }}
      >
      {/* Specular glare sheen overlay */}
      <div aria-hidden="true" className="specular-glare-overlay pointer-events-none" />
      {burst > 0 && (
        <span key={burst} className="heart-burst" onAnimationEnd={() => setBurst(0)} aria-hidden="true">
          <Heart className="h-10 w-10" fill="currentColor" strokeWidth={0} />
        </span>
      )}
      {/* Category accent stripe at top */}
      <div className="stripe-shine h-1 w-full" style={{ background: `linear-gradient(90deg, ${catColor.accent}, ${catColor.accent}AA, ${catColor.accent}44)` }} />

      {/* Image — studio animated showcase sized proportionally to card */}
      <div
        className="product-image-wrap aspect-[5/4] w-full"
        style={{ "--cat-accent": catColor.accent, background: catColor.bg } as React.CSSProperties}
      >
        <div className="product-image-ring" />
        <div className="product-image-enhanced p-1.5">
          <div className="product-image-glow" />
          <div className="product-image-shine" />
          <Link href={productLink(product)} className="relative block h-full w-full">
            {product.images[0] ? (
              <Image
                src={thumbUrl(product.images[0])}
                alt={product.name}
                fill
                sizes="(max-width: 500px) 46vw, (max-width: 768px) 31vw, (max-width: 1280px) 23vw, 210px"
                loading={eager ? "eager" : "lazy"}
                decoding="async"
                quality={75}
                draggable={false}
                className="object-contain p-1 card3d-img"
              />
            ) : (
              <div className="product-image-placeholder h-full w-full rounded-xl">
                <Package className="h-14 w-14" style={{ color: catColor.accent, opacity: 0.5 }} />
              </div>
            )}
          </Link>
        </div>
        <div className="product-image-reflection" />
        {/* Bottom gradient overlay */}
        <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-16 bg-gradient-to-t from-white/70 to-transparent opacity-0 group-hover:opacity-100 transition-opacity z-10" />

        {/* Discount badge — premium modern corner tag */}
        {savingsPercent > 0 && (
          <span className="layer-3d-badge absolute top-1.5 left-1.5 z-20 inline-flex items-center rounded-md bg-[#047857] px-1.5 py-0.5 text-tiny font-black tracking-tight text-white shadow-xs border border-emerald-400/30">
            {savingsPercent}% OFF
          </span>
        )}

        {/* Delivery time pill — bottom-left of image stage */}
        <div className="absolute bottom-1.5 left-1.5 z-20 bg-white/95 rounded-full px-1.5 py-0.5 shadow-sm border border-[#E8E0F7]">
          <span className="text-tiny font-bold text-[#00BCD4]">60 MINS</span>
        </div>
        <GridCompareButton product={product} />
      </div>

      {/* Info — Blinkit anatomy: name, unit, bottom price+ADD row */}
      <div className="p-2 sm:p-2.5 flex-1 flex flex-col">
        <Link href={productLink(product)}>
          <div className="min-h-[30px]">
            <h3 className="text-caption sm:text-body-sm font-semibold text-[#150726] line-clamp-2 leading-tight hover:text-[#2D1B69] transition-colors cursor-pointer">
              {product.name}
            </h3>
          </div>
        </Link>
        {/* Pack size / Unit selector pill — Blinkit style */}
        <div className="flex items-center gap-1.5 my-1">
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
            <span className="text-micro text-[#9B8CB5] truncate">{product.unit}</span>
          )}
        </div>

        {/* Bottom row — aligned single-row price left, ADD button right */}
        <div className="mt-auto flex items-center justify-between gap-1 pt-1.5 min-w-0 w-full">
          <div className="min-w-0 min-h-[32px] flex flex-col justify-start">
            <span className="text-body-sm sm:text-body-md font-extrabold text-[#150726] tabular-nums leading-tight whitespace-nowrap">
              {formatINR(product.price)}
            </span>
            {product.mrp > product.price && (
              <span className="text-tiny text-[#9B8CB5] line-through tabular-nums leading-tight whitespace-nowrap">
                {formatINR(product.mrp)}
              </span>
            )}
          </div>
          <div className="flex-shrink-0">
            <button
              onClick={handleAdd}
              disabled={blocked}
              title={blocked ? "Not serving your pincode yet" : undefined}
              className={`btn-add btn-add-enhanced cursor-pointer whitespace-nowrap !min-w-0 !px-2 sm:!px-2.5 !py-1 !text-micro sm:!text-caption gap-1 ${added ? "added" : ""}`}
            >
              {added ? (
                <><CheckCircle2 className="h-3.5 w-3.5" /> Added</>
              ) : (
                <><ShoppingCart className="h-3.5 w-3.5 hidden xl:inline-block" /> ADD</>
              )}
            </button>
          </div>
        </div>
      </div>

      <VariantOptionsModal
        open={optionsOpen}
        onClose={() => setOptionsOpen(false)}
        product={product as unknown as import("@/lib/pricing").DisplayProduct}
      />
      </div>
    </ProductCard3D>
  );
}

function ProductListCard({ product, eager = false }: { product: Product; onAddToCart: (p: Product, qty?: number) => void; eager?: boolean }) {
  const [added, setAdded] = useState(false);
  const tryAdd = useAddToCart();
  const blocked = useAreaBlocked();
  const [optionsOpen, setOptionsOpen] = useState(false);
  const optLabel = optionsLabel(product);
  const { wishlisted, toggle: toggleWishlist } = useWishlistToggle(product);
  const { comparing, canAdd, toggle: toggleCompare } = useCompareToggle(product);
  const catColor = getCatColor(product.categorySlug);
  const savingsPercent = product.mrp > product.price ? Math.round(((product.mrp - product.price) / product.mrp) * 100) : 0;

  const handleAdd = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (blocked) return;
    if (optLabel) {
      setOptionsOpen(true);
      return;
    }
    if (!tryAdd(product)) return;
    setAdded(true);
    setTimeout(() => setAdded(false), 2000);
  };

  const handleWishlist = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    toggleWishlist();
  };

  const handleCompare = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!comparing && !canAdd) return;
    toggleCompare();
  };

  return (
    <div
      className="card-lift group flex gap-0 rounded-2xl bg-white overflow-hidden border border-[#DDD6EE]"
      style={{
        boxShadow: '0 1px 3px rgba(26,10,51,0.04)',
      }}
    >
      {/* Left color accent */}
      <div className="w-1.5 flex-shrink-0" style={{ background: `linear-gradient(180deg, ${catColor.accent}, ${catColor.accent}88, ${catColor.accent}44)` }} />

      {/* Image */}
      <div
        className="product-image-wrap aspect-square relative h-36 w-36 sm:h-44 sm:w-44 flex-shrink-0 !border-b-0 border-r border-[#EDE7F6]"
        style={{ "--cat-accent": catColor.accent, background: catColor.bg } as React.CSSProperties}
      >
        <div className="product-image-enhanced p-2">
          <div className="product-image-shine" />
          <Link href={productLink(product)} className="relative block h-full w-full">
            {product.images[0] ? (
              <Image
                src={thumbUrl(product.images[0])}
                alt={product.name}
                fill
                sizes="(max-width: 640px) 144px, 176px"
                loading={eager ? "eager" : "lazy"}
                decoding="async"
                quality={75}
                draggable={false}
                className="object-contain p-1.5"
              />
            ) : (
              <div className="product-image-placeholder h-full w-full rounded-xl">
                <Package className="h-12 w-12" style={{ color: catColor.accent, opacity: 0.5 }} />
              </div>
            )}
          </Link>
        </div>
        <div className="product-image-reflection" />
        {savingsPercent > 0 && (
          <span className="absolute top-2 left-2 z-20 inline-flex items-center rounded-md bg-[#047857] px-1.5 py-0.5 text-tiny font-black tracking-tight text-white shadow-xs">
            {savingsPercent}% OFF
          </span>
        )}
        <button
          onClick={handleWishlist}
          className="absolute top-2 right-2 z-20 flex h-8 w-8 items-center justify-center rounded-full transition-all"
          style={{
            background: wishlisted ? '#FCE4EC' : 'rgba(255,255,255,0.92)',
            boxShadow: wishlisted ? '0 2px 8px rgba(239,68,68,0.3)' : '0 2px 8px rgba(0,0,0,0.1)',
          }}
          title={wishlisted ? "Remove from Wishlist" : "Add to Wishlist"}
        >
          <Heart className={`h-3.5 w-3.5 ${wishlisted ? "fill-red-500 text-red-500" : "text-gray-400"}`} />
        </button>
        <button
          onClick={handleCompare}
          disabled={!comparing && !canAdd}
          className="absolute bottom-2 right-2 z-20 flex h-8 w-8 items-center justify-center rounded-full transition-all disabled:opacity-40"
          style={{
            background: comparing ? '#EDE7F6' : 'rgba(255,255,255,0.92)',
            boxShadow: comparing ? '0 2px 8px rgba(45,27,105,0.3)' : '0 2px 8px rgba(0,0,0,0.1)',
          }}
          title={comparing ? "Remove from Compare" : canAdd ? "Add to Compare" : "Compare is full (4 products)"}
        >
          <GitCompareArrows className={`h-4 w-4 ${comparing ? "text-[#2D1B69]" : "text-gray-400"}`} />
        </button>
      </div>

      {/* Info */}
      <div className="flex-1 p-4 flex flex-col">
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              {product.brand && (
                <span
                  className="rounded-md px-2 py-0.5 text-tiny font-black uppercase tracking-wider"
                  style={{ background: catColor.bg, color: catColor.text }}
                >
                  {product.brand}
                </span>
              )}
              <span
                className="rounded-md px-2 py-0.5 text-tiny font-bold"
                style={{ background: `${catColor.accent}0A`, color: catColor.accent }}
              >
                {product.category}
              </span>
            </div>
            <Link href={productLink(product)}>
              <h3 className="text-sm font-bold text-[var(--text-primary)] hover:text-[var(--brand)] transition-colors cursor-pointer">
                {product.name}
              </h3>
            </Link>
            <p className="mt-1 text-xs text-[var(--text-muted)] line-clamp-2">{product.shortDescription}</p>
          </div>

          <div
            className="flex items-center gap-1 rounded-lg px-2 py-1 flex-shrink-0 bg-[#F0ECF9] border border-[#DDD6EE]"
          >
            <span className="text-xs font-black text-[#7CB518]">{product.rating}</span>
            <Star className="h-3 w-3" style={{ fill: '#7CB518', color: '#7CB518' }} />
          </div>
        </div>

        <div className="mt-auto pt-3 flex flex-wrap items-center gap-x-5 gap-y-2.5">
          <div>
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="text-xl md:text-2xl font-black text-[var(--text-primary)] tabular-nums whitespace-nowrap">{formatINR(product.price)}</span>
              {product.mrp > product.price && (
                <span className="text-xs text-[var(--text-muted)] line-through font-medium tabular-nums whitespace-nowrap">{formatINR(product.mrp)}</span>
              )}
            </div>
            {product.bulkLabel && (
              <div className="flex items-center gap-1 mt-0.5">
                <Tag className="h-3 w-3 text-emerald-600" />
                <p className="text-tiny font-bold text-emerald-600">{product.bulkLabel}</p>
              </div>
            )}
          </div>

          {!blocked && (
            <DeliveryBadge days={product.deliveryDays} freeDelivery={product.freeDelivery} />
          )}
          <ReplaceBadge />

          <div className="ml-auto flex flex-col items-stretch gap-2">
            <button
              onClick={handleAdd}
              disabled={blocked}
              title={blocked ? "Not serving your pincode yet" : undefined}
              className="btn-shine flex items-center gap-2 rounded-xl px-6 py-3 text-xs font-black transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
              style={
                added
                  ? { background: 'linear-gradient(135deg, #059669, #059669)', color: 'white', boxShadow: '0 4px 16px rgba(16,185,129,0.35)' }
                  : {
                      background: 'linear-gradient(135deg, #7CB518, #6A9C14)',
                      color: 'white',
                      boxShadow: '0 3px 12px rgba(124,181,24,0.30)',
                    }
              }
              onMouseEnter={(e) => {
                if (!added) e.currentTarget.style.boxShadow = '0 6px 24px rgba(124,181,24,0.40)';
              }}
              onMouseLeave={(e) => {
                if (!added) e.currentTarget.style.boxShadow = '0 3px 12px rgba(124,181,24,0.30)';
              }}
            >
              {added ? (
                <>
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                  Added
                </>
              ) : (
                <>
                  <ShoppingCart className="h-4 w-4" /> Add to Cart
                </>
              )}
            </button>
            {optLabel && (
              <button
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOptionsOpen(true); }}
                className="flex items-center justify-center gap-1 rounded-xl px-4 py-2 text-micro font-black bg-[#F0ECF9] text-[#2D1B69] hover:bg-[#E8E0F7] transition-all"
              >
                {optLabel} <ChevronDown className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        <VariantOptionsModal
          open={optionsOpen}
          onClose={() => setOptionsOpen(false)}
          product={product as unknown as import("@/lib/pricing").DisplayProduct}
        />
      </div>
    </div>
  );
}

export default function ProductsPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center py-20"><div className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--border)] border-t-[var(--cyan)]" /></div>}>
      <ProductsContent />
    </Suspense>
  );
}
