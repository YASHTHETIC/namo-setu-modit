"use client";

import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { thumbUrl } from "@/components/product-thumb";
import { Search, X, ChevronRight, Sparkles, Truck, Package, Clock, TrendingUp } from "lucide-react";

import { getSearchSuggestions, type SearchSuggestion } from "@/lib/search-suggestions";
import type { Product } from "@/lib/product-data";
import { preloadStaticCatalog } from "@/lib/api-hooks";
import { haptic } from "@/lib/haptics";

/**
 * NeuralSearch — God-level AI-powered instant search.
 *
 * • Neural (fuzzy) matching across product names, brands, categories
 * • Instant dropdown with thumbnail previews as you type
 * • Category quick-chips below the input
 * • Arrow-key navigation + Enter to open product
 * • Haptic tick on each suggestion highlight (mobile feel)
 * • Reduced-motion safe (dropdown still appears, no animation)
 */
interface NeuralSearchProps {
  className?: string;
  placeholder?: string;
}

export function NeuralSearch({ className = "", placeholder = "Search materials, brands, categories…" }: NeuralSearchProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLUListElement>(null);

  // Recent searches (shared key with the classic search box) + trending.
  const [recents, setRecents] = useState<string[]>([]);
  // Static catalog loads lazily on first focus (keeps 1.45MB out of the
  // every-page bundle); suggestions light up as soon as it lands.
  const [staticProducts, setStaticProducts] = useState<Product[] | null>(null);
  useEffect(() => {
    if (!focused) return;
    try {
      const raw = localStorage.getItem("modit-recent-searches");
      setRecents(raw ? (JSON.parse(raw) as string[]).slice(0, 6) : []);
    } catch {
      setRecents([]);
    }
    let live = true;
    void preloadStaticCatalog().then((m) => {
      if (live) setStaticProducts(m.products as Product[]);
    });
    return () => {
      live = false;
    };
  }, [focused]);

  const saveRecent = useCallback((term: string) => {
    const t = term.trim();
    if (!t) return;
    try {
      const prev: string[] = JSON.parse(localStorage.getItem("modit-recent-searches") || "[]");
      const next = [t, ...prev.filter((s) => s.toLowerCase() !== t.toLowerCase())].slice(0, 6);
      localStorage.setItem("modit-recent-searches", JSON.stringify(next));
      setRecents(next);
    } catch {
      /* storage unavailable — search still works */
    }
  }, []);

  const clearRecents = useCallback(() => {
    try { localStorage.removeItem("modit-recent-searches"); } catch { /* noop */ }
    setRecents([]);
  }, []);

  const suggestions = useMemo(
    () => (staticProducts ? getSearchSuggestions(query, staticProducts, 8) : []),
    [query, staticProducts]
  );

  const open = focused && suggestions.length > 0;

  const selectSuggestion = useCallback((s: SearchSuggestion) => {
    saveRecent(s.query);
    setQuery("");
    setFocused(false);
    setHighlighted(-1);
    haptic("success");
    router.push(`/products?search=${encodeURIComponent(s.query)}`);
  }, [saveRecent, router]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (!open) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setHighlighted((p) => Math.min(p + 1, suggestions.length - 1));
        haptic("tick");
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setHighlighted((p) => Math.max(p - 1, -1));
        haptic("tick");
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (highlighted >= 0) {
          selectSuggestion(suggestions[highlighted]);
        } else if (query.trim()) {
          saveRecent(query.trim());
          router.push(`/products?search=${encodeURIComponent(query.trim())}`);
        }
      } else if (e.key === "Escape") {
        setFocused(false);
        setHighlighted(-1);
      }
    },
    [open, query, highlighted, suggestions, selectSuggestion, saveRecent, router],
  );

  const scrollToHighlighted = useCallback(() => {
    if (!dropdownRef.current || highlighted < 0) return;
    const node = dropdownRef.current.children[highlighted] as HTMLElement | undefined;
    if (node) {
      const rect = node.getBoundingClientRect();
      const parentRect = dropdownRef.current.getBoundingClientRect();
      if (rect.bottom > parentRect.bottom) dropdownRef.current.scrollTop += rect.bottom - parentRect.bottom;
      if (rect.top < parentRect.top) dropdownRef.current.scrollTop += rect.top - parentRect.top;
    }
  }, [dropdownRef, highlighted]);

  useEffect(() => {
    scrollToHighlighted();
  }, [highlighted, scrollToHighlighted]);

  // Category chips (neural quick-filters)
  const CATEGORY_CHIPS = [
    { label: "Cement", slug: "cement", icon: Package },
    { label: "Paint", slug: "painting", icon: Truck },
    { label: "Lighting", slug: "lighting", icon: Package },
    { label: "Tiles", slug: "tiling", icon: Truck },
    { label: "Electrical", slug: "electrical", icon: Package },
  ];

  const TRENDING_SEARCHES = [
    "Cement 50kg",
    "Asian Paints Royale",
    "LED downlight",
    "Tile adhesive",
    "Dr Fixit waterproofing",
    "Wall putty",
  ];

  return (
    <div className={`relative w-full ${className}`}>
      {/* Input */}
      <div className="relative">
        <div className="absolute left-3.5 top-1/2 -translate-y-1/2 z-10 text-[#2D1B69]/75 pointer-events-none">
          <Search className="h-4 w-4" />
        </div>
        <input
          ref={inputRef}
          type="text"
          placeholder={placeholder}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setFocused(true);
            setHighlighted(-1);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            // Keep dropdown open briefly for click selection
            setTimeout(() => setFocused(false), 150);
          }}
          onKeyDown={handleKeyDown}
          className="w-full pl-10 pr-9 py-2.5 sm:py-3.5 rounded-2xl border border-white/30 bg-white/95 backdrop-blur text-[#150726] font-bold placeholder:text-[#9B8CB5]/80 focus:outline-none focus:border-[#7CB518] focus:ring-2 focus:ring-[#7CB518]/25 transition-all shadow-lg"
          autoComplete="off"
          spellCheck={false}
        />
        {query.trim() && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setFocused(false);
              setHighlighted(-1);
              inputRef.current?.blur();
            }}
            aria-label="Clear search"
            className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9B8CB5] hover:text-[#E91E63] transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Neural dropdown */}
      {open && (
        <ul
          ref={dropdownRef}
          role="listbox"
          className="absolute z-50 mt-1.5 w-full rounded-2xl border border-[#DDD6EE] bg-white shadow-[0_24px_48px_-12px_rgba(21,7,38,0.28)] overflow-hidden max-h-[60vh] sm:max-h-[420px] overflow-y-auto"
        >
          <li className="px-4 py-2 border-b border-[#F0ECF9] bg-[#F8F6FC]">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#F8CB46]" />
              <span className="text-tiny font-black text-[#2D1B69] uppercase tracking-wider">Neural matches</span>
            </div>
          </li>
          {suggestions.map((s, i) => (
            <li
              key={s.query}
              role="option"
              aria-selected={highlighted === i}
              onMouseEnter={() => setHighlighted(i)}
              onClick={() => selectSuggestion(s)}
              className={`px-3.5 sm:px-4 py-2.5 sm:py-3 cursor-pointer border-b border-[#F0ECF9] last:border-0 transition-all ${
                highlighted === i
                  ? "bg-[#F0ECF9] text-[#2D1B69] font-black"
                  : "text-[#150726] hover:bg-[#F8F6FC] hover:text-[#2D1B69]"
              }`}
            >
              <div className="flex items-center gap-3">
                {s.image ? (
                  <div className="product-thumb-blend relative h-10 w-10 flex-shrink-0 rounded-lg overflow-hidden border border-[#EDE7F6] bg-[#F8F6FC] flex items-center justify-center">
                    <Image src={thumbUrl(s.image)} alt={s.text} width={40} height={40} sizes="48px" className="h-full w-full object-contain p-0.5" loading="eager" decoding="async" />
                  </div>
                ) : (
                  <div className="h-10 w-10 flex-shrink-0 rounded-lg flex items-center justify-center border border-[#EDE7F6] bg-[#F0ECF9] text-[#7CB518] font-black">
                    <Package className="h-5 w-5" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-body-sm font-bold truncate">{s.text}</p>
                  {s.category && (
                    <p className="text-tiny text-[#9B8CB5] truncate">{s.category}</p>
                  )}
                </div>
                <ChevronRight className="h-3.5 w-3.5 text-[#9B8CB5] flex-shrink-0" />
              </div>
            </li>
          ))}
          {suggestions.length === 0 && query.trim() && (
            <li className="px-4 py-4 text-center text-tiny text-[#9B8CB5] font-bold">
              No neural matches for “{query}”. Try cement, paint, tiles or lighting.
            </li>
          )}
        </ul>
      )}

      {/* Recents + trending + category quick-jump (shown when empty/focused) */}
      {!open && focused && query.trim() === "" && (
        <div className="mt-2 space-y-2">
          {recents.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-tiny font-black text-[#9B8CB5] uppercase tracking-wider">
                <Clock className="h-3 w-3" /> Recent
              </span>
              {recents.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => { saveRecent(r); haptic("tick"); router.push(`/products?search=${encodeURIComponent(r)}`); }}
                  className="px-2.5 py-1 rounded-full text-tiny font-bold border border-[#2D1B69]/25 bg-white/90 text-[#2D1B69] hover:bg-[#2D1B69] hover:text-white transition-all shadow-sm"
                >
                  {r}
                </button>
              ))}
              <button
                type="button"
                onClick={clearRecents}
                className="px-2 py-1 text-tiny font-bold text-[#9B8CB5] hover:text-[#E91E63] transition-colors"
              >
                Clear
              </button>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-tiny font-black text-[#9B8CB5] uppercase tracking-wider">
              <TrendingUp className="h-3 w-3 text-[#7CB518]" /> Trending
            </span>
            {TRENDING_SEARCHES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => { saveRecent(t); haptic("tick"); router.push(`/products?search=${encodeURIComponent(t)}`); }}
                className="px-2.5 py-1 rounded-full text-tiny font-bold border border-[#7CB518]/40 bg-[#F0F9E8] text-[#2D1B69] hover:bg-[#7CB518] hover:text-white transition-all shadow-sm"
              >
                {t}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-tiny font-black text-[#9B8CB5] uppercase tracking-wider">Neural quick-jump</span>
            {CATEGORY_CHIPS.map(({ label, slug, icon: Icon }) => (
              <button
                key={slug}
                type="button"
                onClick={() => {
                  setQuery("");
                  setFocused(false);
                  haptic("tick");
                  router.push(`/products?category=${slug}`);
                }}
                className="px-3 py-1.5 rounded-full text-tiny font-bold border border-white/20 bg-white/80 text-[#2D1B69] hover:bg-[#7CB518] hover:text-white transition-all shadow-sm"
              >
                <Icon className="h-3 w-3 mr-1" /> {label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
