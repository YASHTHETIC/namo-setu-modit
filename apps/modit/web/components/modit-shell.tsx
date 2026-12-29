"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { clearAccessToken } from "@/lib/auth";
import { useCurrentUser } from "@/lib/use-current-user";
import { ImageGuard } from "@/components/product-thumb";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bath, Bell, ChevronDown, ChevronRight, Droplets, GitCompare, Hammer, Heart, Layers, LayoutDashboard, LayoutGrid, Lightbulb, LogOut, Menu, Package, Paintbrush, Plug, Search, ShieldCheck, ShoppingCart, Store, User, Wrench, X, Zap, type LucideIcon } from "lucide-react";

import { useCartStore } from "@/lib/cart-store";

import { categories } from "@/lib/catalog-categories";
import type { Product } from "@/lib/product-data";
import { useSearchProducts, useCategories, preloadStaticCatalog } from "@/lib/api-hooks";
import { useDisplayProducts } from "@/lib/pricing";
import { useRotatingText, SEARCH_HINTS } from "@/lib/use-rotating-text";
import { ModitLogo } from "@/components/modit-logo";
import { BottomNav } from "@/components/bottom-nav";
import dynamic from "next/dynamic";

// Cart drawer is on-demand UI mounted on every page — lazy chunk so its
// code (quantity/preferences logic) doesn't weigh down first load.
const CartDrawer = dynamic(() => import("@/widgets/cart-drawer").then((m) => m.CartDrawer), { ssr: false });
import { useCartUi } from "@/lib/cart-ui";
import { ComparisonBar } from "@/components/comparison-bar";
import { PushNotificationPrompt } from "@/components/push-notification-prompt";
import { LocationMenu } from "@/components/location-menu";
import { HighlightedText } from "@/components/highlighted-text";
import { getSearchSuggestions } from "@/lib/search-suggestions";
import { SiteFooter } from "@/components/site-footer";
import { useHideOnScroll } from "@/lib/use-hide-on-scroll";
import { SaleBanner } from "@/components/sale-banner";
import { useModalBehavior } from "@/lib/use-modal-behavior";


/** Trade icon per category slug (mega menu + mobile menu). Falls back to Package. */
const CATEGORY_ICONS: Record<string, LucideIcon> = {
  cement: Layers,
  painting: Paintbrush,
  lighting: Lightbulb,
  tiling: LayoutGrid,
  conduits: Plug,
  "hardware-tools": Hammer,
  hinges: Wrench,
  pipes: Droplets,
  sanitary: Bath,
  waterproofing: ShieldCheck,
  electrical: Zap,
};

export function CategoryTileIcon({ slug, className }: { slug: string; className?: string }) {
  const Icon = CATEGORY_ICONS[slug] ?? Package;
  return <Icon className={className} aria-hidden />;
}

export function ModitShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const currentPath = pathname ?? "";
  const searchHint = useRotatingText(SEARCH_HINTS);
  const router = useRouter();
  const isHome = currentPath === "/";
  const isAuth = currentPath.startsWith("/auth");
  // Ops platforms (staff admin, supplier hub) render their own chrome —
  // buyers never see buyer header/footer/nav there and vice versa.
  const isOps = currentPath.startsWith("/admin") || currentPath.startsWith("/supplier");

  const [searchQuery, setSearchQuery] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [showMobileSearch, setShowMobileSearch] = useState(false);
  const headerHidden = useHideOnScroll(140);
  const [searchFocused, setSearchFocused] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(-1);
  const [recentTerms, setRecentTerms] = useState<string[]>(() => {
    try {
      if (typeof window === "undefined") return [];
      const raw = localStorage.getItem("modit-recent-searches");
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((t) => typeof t === "string").slice(0, 6) : [];
    } catch {
      return [];
    }
  });
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const queryClient = useQueryClient();
  const { data: me, loggedIn, isStaff, isSupplier } = useCurrentUser();
  const handleSignOut = () => {
    clearAccessToken();
    queryClient.removeQueries({ queryKey: ["modit", "me"] });
    setShowUserMenu(false);
    setShowMobileMenu(false);
    router.push("/");
  };

  const { data: apiSearchResults = [] } = useSearchProducts(searchQuery);
  const searchResults = useDisplayProducts(apiSearchResults as Product[]);
  const { data: apiCategories = [] } = useCategories();
  const categoriesList = (apiCategories.length > 0 ? apiCategories : categories) as typeof categories;

  // Instant local suggestions: lazy static catalog on first search intent,
  // live API results until/if it lands. Keeps the 1.45MB catalog out of the
  // every-page bundle (shell previously imported it statically).
  const [staticForSuggestions, setStaticForSuggestions] = useState<Product[] | null>(null);
  useEffect(() => {
    if (searchQuery.trim().length < 1 || staticForSuggestions) return;
    let live = true;
    void preloadStaticCatalog().then((m) => {
      if (live) setStaticForSuggestions(m.products as Product[]);
    });
    return () => {
      live = false;
    };
  }, [searchQuery, staticForSuggestions]);
  const suggestions = useMemo(
    () =>
      searchQuery.trim().length >= 1
        ? getSearchSuggestions(searchQuery, staticForSuggestions ?? (apiSearchResults as Product[]), 6)
        : [],
    [searchQuery, staticForSuggestions, apiSearchResults]
  );

  const searchRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  const cartItems = useCartStore((state) => state.items);
  const cartCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  // Persisted cart rehydrates only on the client — gate cart chrome until
  // mounted so server (empty) and first client render agree (no hydration flash).
  const [cartMounted, setCartMounted] = useState(false);
  useEffect(() => { setCartMounted(true); }, []);
  const shownCartCount = cartMounted ? cartCount : 0;
  const openDrawer = useCartUi((s) => s.openDrawer);

  const megaMenuItems = useMemo(
    () =>
      categoriesList.slice(0, 10).map((category) => ({
        ...category,
        image: undefined,
      })),
    [categoriesList]
  );

  useEffect(() => {
    if (searchQuery.length >= 1) {
      setShowSearch(true);
    } else {
      setShowSearch(false);
    }
    setHighlightIdx(-1);
  }, [searchQuery]);

  useEffect(() => {
    function handleClick(event: MouseEvent) {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) setShowSearch(false);
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) setShowUserMenu(false);
    }

    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setShowSearch(false);
        setShowUserMenu(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, []);

  useModalBehavior(showMobileMenu, () => setShowMobileMenu(false));
  useModalBehavior(showMobileSearch, () => { setShowMobileSearch(false); setShowSearch(false); setSearchQuery(""); });

  useEffect(() => {
    setShowUserMenu(false);
    setShowMobileMenu(false);
    setShowSearch(false);
    setShowMobileSearch(false);
  }, [currentPath]);

  const submitSearch = (term?: string) => {
    const query = (term ?? searchQuery).trim();
    if (!query) return;
    try {
      if (typeof window !== "undefined") {
        const updated = [query, ...recentTerms.filter((t) => t !== query)].slice(0, 6);
        setRecentTerms(updated);
        localStorage.setItem("modit-recent-searches", JSON.stringify(updated));
      }
    } catch {
      /* storage unavailable */
    }
    setShowSearch(false);
    setShowMobileSearch(false);
    setSearchFocused(false);
    router.push(`/products?search=${encodeURIComponent(query)}`);
  };

  if (isHome || isAuth || isOps) {
    return <>{children}</>;
  }

  return (
    <div className="app-shell min-h-screen">
      {/* Announcement bar (announce-bar CSS owns vertical padding + notch inset) */}
      <div className="announce-bar bg-[#150726] text-[#F8CB46] text-center font-bold tracking-wide">
        Materials on Door — enterprise procurement, bulk orders, and 60-minute delivery.
      </div>

      <header className={`sticky top-0 z-50 glass-cyber border-b border-white/10 transition-all duration-300 shadow-[0_12px_36px_rgba(0,0,0,0.45)] ${headerHidden ? "-translate-y-full" : "translate-y-0"}`} style={{ paddingTop: "var(--safe-t)" }}>
        <div className="market-container flex min-h-[56px] sm:min-h-[60px] md:min-h-[64px] lg:min-h-[68px] items-center gap-2 sm:gap-3 md:gap-4 px-3 sm:px-6 py-2 sm:py-2.5 md:py-3">
          <Link href="/" className="flex shrink-0 items-center gap-2 sm:gap-3 touch-target group">
            <ModitLogo light priority className="h-[32px] sm:h-[36px] md:h-[40px] lg:h-[44px] w-auto drop-shadow-[0_0_12px_rgba(255,255,255,0.2)] transition-transform group-hover:scale-105" />
          </Link>

          <div className="hidden flex-col justify-center xl:flex" aria-label="Delivery location">
            <LocationMenu />
          </div>

          <div className="hidden flex-1 items-center md:flex">
            <div ref={searchRef} className="relative w-full">
              <div className="flex h-11 md:h-12 lg:h-[52px] items-center overflow-hidden rounded-2xl border border-white/20 bg-white/95 backdrop-blur-md shadow-sm transition-all focus-within:shadow-[0_0_25px_rgba(124,181,24,0.3)] focus-within:border-[#7CB518]">
                <div className="pl-[18px] flex items-center pointer-events-none flex-shrink-0">
                  <Search className="h-[18px] w-[18px] text-[#9B8CB5]" />
                </div>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setSearchFocused(false)}
                  onKeyDown={(event) => {
                    if (event.key === "ArrowDown") {
                      event.preventDefault();
                      setHighlightIdx((i) => Math.min(i + 1, suggestions.length - 1));
                    } else if (event.key === "ArrowUp") {
                      event.preventDefault();
                      setHighlightIdx((i) => Math.max(i - 1, -1));
                    } else if (event.key === "Enter") {
                      event.preventDefault();
                      if (highlightIdx >= 0 && suggestions[highlightIdx]) {
                        submitSearch(suggestions[highlightIdx].query);
                      } else {
                        submitSearch();
                      }
                    } else if (event.key === "Escape") {
                      setSearchQuery("");
                      setSearchFocused(false);
                      setShowSearch(false);
                    }
                  }}
                  placeholder={searchHint}
                  aria-label="Search products"
                  aria-expanded={showSearch}
                  aria-controls="modit-search-listbox"
                  role="combobox"
                  aria-autocomplete="list" autoComplete="off"
                  className="h-full flex-1 border-0 bg-transparent px-3 text-body-md text-[#150726] placeholder:text-[#9B8CB5] focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setShowSearch(false);
                    }}
                    aria-label="Clear search"
                    className="mr-1 flex h-7 w-7 items-center justify-center rounded-full hover:bg-[#F0ECF9] text-[#9B8CB5] hover:text-[#150726] transition-colors cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => submitSearch()}
                  className="m-1.5 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-r from-[#2D1B69] to-[#1E0D36] hover:from-[#1E0D36] hover:to-[#150726] text-white transition-all shadow-md flex-shrink-0 cursor-pointer hover:scale-105 active:scale-95"
                  aria-label="Search"
                >
                  <Search className="h-4 w-4" />
                </button>
              </div>

              {(showSearch || (searchFocused && suggestions.length === 0)) && (
                <div
                  id="modit-search-listbox"
                  role="listbox"
                  onMouseDown={(e) => e.preventDefault()}
                  className="absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-[20px] border border-[#EDE7F6] bg-white shadow-2xl animate-slide-down"
                >
                    {searchQuery.trim() === "" ? (
                      <div className="p-4">
                        {recentTerms.length > 0 && (
                          <div className="mb-3">
                            <p className="mb-2 text-micro font-bold uppercase tracking-wider text-[var(--text-muted)]">Recent</p>
                            <div className="flex flex-wrap gap-1.5">
                              {recentTerms.map((term) => (
                                <button
                                  key={term}
                                  type="button"
                                  onClick={() => submitSearch(term)}
                                  className="rounded-full border border-[var(--border)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--brand)] hover:text-[var(--brand)]"
                                >
                                  {term}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                        <p className="mb-2 text-micro font-bold uppercase tracking-wider text-[var(--text-muted)]">Popular</p>
                        <div className="flex flex-wrap gap-1.5">
                          {["Cement", "Paint", "Tiles", "Plywood", "LED Lights", "TMT Bars"].map((term) => (
                            <button
                              key={term}
                              type="button"
                              onClick={() => submitSearch(term)}
                              className="rounded-full border border-[var(--border)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--brand)] hover:text-[var(--brand)]"
                            >
                              {term}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : suggestions.length > 0 ? (
                      <>
                        {suggestions.map((s, idx) => (
                          <button
                            key={s.text}
                            type="button"
                            onClick={() => submitSearch(s.query)}
                            className={`flex w-full items-center gap-3 border-b border-[#F0ECF9] px-4 py-2.5 text-left transition-colors last:border-0 cursor-pointer ${
                              highlightIdx === idx ? "bg-[#F0ECF9]" : "hover:bg-[#F8F6FC]"
                            }`}
                          >
                            <div className="product-thumb-blend relative h-8 w-8 overflow-hidden rounded-lg bg-[#F7F4FC] border border-[#EDE7F6] flex-shrink-0 flex items-center justify-center">
                              {s.image ? (
                                <ImageGuard src={s.image} alt={s.text} width={32} height={32} loading="eager" draggable={false} className="h-full w-full object-contain p-0.5" />
                              ) : (
                                <Search className="h-4 w-4 text-[#9B8CB5]" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-body-sm text-[#150726]">
                                <HighlightedText text={s.text} query={searchQuery} markClassName="font-extrabold text-[#150726]" />
                              </p>
                            </div>
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => submitSearch()}
                          className="flex w-full items-center justify-center gap-1.5 bg-[#F7F4FC] hover:bg-[#F0ECF9] px-4 py-2.5 text-caption font-bold text-[#2D1B69] transition-colors cursor-pointer"
                        >
                          See all results for &ldquo;{searchQuery}&rdquo; <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => submitSearch()}
                        className="flex w-full items-center gap-3 px-4 py-4 text-left transition-colors hover:bg-[var(--bg-subtle)] cursor-pointer"
                      >
                        <Search className="h-4 w-4 text-[var(--text-muted)] flex-shrink-0" />
                        <span className="text-sm text-[var(--text-secondary)]">
                          Search for &ldquo;{searchQuery.trim()}&rdquo;
                        </span>
                      </button>
                    )}
                  </div>
              )}
            </div>
          </div>

          {/* Desktop: cart button (gray when empty, green with total when filled) + account */}
          <div className="ml-auto hidden items-center gap-2 lg:flex">
            <button onClick={() => openDrawer()} className={`relative inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white shadow-lg transition-all ${shownCartCount > 0 ? "bg-[#7CB518] hover:bg-[#6A9C14] shadow-green-500/25" : "bg-white/10 hover:bg-white/15 ring-1 ring-white/15 shadow-black/30"}`} aria-label="Open cart">
              <ShoppingCart className="h-5 w-5" />
              {shownCartCount > 0 ? (
                <span className="tabular-nums">{cartCount} item{cartCount === 1 ? "" : "s"} · ₹{cartItems.reduce((s, i) => s + (i.unitPrice ?? i.product.price) * i.quantity, 0).toLocaleString("en-IN")}</span>
              ) : (
                "My Cart"
              )}
            </button>
            <div ref={userMenuRef} className="relative">
              <button
                type="button"
                aria-expanded={showUserMenu}
                aria-haspopup="menu"
                onClick={() => setShowUserMenu((value) => !value)}
                className="inline-flex items-center gap-2 rounded-full bg-gradient-to-br from-[var(--brand)] to-[var(--brand-hover)] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_4px_12px_rgba(194,65,12,0.25)] transition-all hover:shadow-[0_6px_16px_rgba(45,27,105,0.3)]"
              >
                <User className="h-4 w-4" />
                {loggedIn && me?.full_name ? me.full_name.split(" ")[0] : "Account"}
                <ChevronDown className={`h-4 w-4 transition-transform ${showUserMenu ? "rotate-180" : ""}`} />
              </button>
              {showUserMenu && (
                <div role="menu" className="absolute right-0 top-full z-50 mt-3 w-64 overflow-hidden rounded-[24px] border border-[var(--border)] bg-white shadow-[var(--shadow-xl)] animate-slide-down">
                    <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-3.5">
                      <p className="truncate text-sm font-semibold text-[var(--text)]">
                        {loggedIn ? (me?.full_name || "Your Account") : "Welcome to MODIT"}
                      </p>
                      <p className="truncate text-xs text-[var(--text-muted)]">
                        {loggedIn && me?.email ? me.email : "Sign in for orders, invoices & saved lists"}
                      </p>
                    </div>
                    <div className="p-2">
                      {!loggedIn ? (
                        <>
                          <Link role="menuitem" href="/auth" onClick={() => setShowUserMenu(false)} className="flex items-center gap-2 rounded-2xl px-3 py-2.5 text-sm font-semibold text-[var(--text)] transition-colors hover:bg-[var(--brand-50)]">
                            <User className="h-4 w-4 text-[var(--brand)]" /> Sign in
                          </Link>
                          <Link role="menuitem" href="/auth/register" onClick={() => setShowUserMenu(false)} className="flex items-center gap-2 rounded-2xl px-3 py-2.5 text-sm text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)]">
                            Create account
                          </Link>
                          <div className="my-2 border-t border-[var(--border-subtle)]" />
                        </>
                      ) : (
                        <>
                          <Link role="menuitem" href="/dashboard" onClick={() => setShowUserMenu(false)} className="flex items-center gap-2 rounded-2xl px-3 py-2.5 text-sm font-medium text-[var(--text)] transition-colors hover:bg-[var(--bg-subtle)]">
                            <LayoutDashboard className="h-4 w-4" /> Buyer dashboard
                          </Link>
                          <Link role="menuitem" href="/notifications" onClick={() => setShowUserMenu(false)} className="flex items-center gap-2 rounded-2xl px-3 py-2.5 text-sm text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)]">
                            <Bell className="h-4 w-4" /> Notifications
                          </Link>
                        </>
                      )}
                      <Link role="menuitem" href="/orders" onClick={() => setShowUserMenu(false)} className="flex items-center gap-2 rounded-2xl px-3 py-2.5 text-sm text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)]">
                        <Package className="h-4 w-4" /> Orders
                      </Link>
                      <Link role="menuitem" href="/wishlist" onClick={() => setShowUserMenu(false)} className="flex items-center gap-2 rounded-2xl px-3 py-2.5 text-sm text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)]">
                        <Heart className="h-4 w-4" /> Wishlist
                      </Link>
                      <Link role="menuitem" href="/compare" onClick={() => setShowUserMenu(false)} className="flex items-center gap-2 rounded-2xl px-3 py-2.5 text-sm text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)]">
                        <GitCompare className="h-4 w-4" /> Compare
                      </Link>
                      <div className="my-2 border-t border-[var(--border-subtle)]" />
                      {loggedIn && (isSupplier || isStaff) ? (
                        <Link role="menuitem" href="/supplier" onClick={() => setShowUserMenu(false)} className="flex items-center gap-2 rounded-2xl px-3 py-2.5 text-sm text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)]">
                          <Store className="h-4 w-4" /> Supplier Hub
                        </Link>
                      ) : (
                        <Link role="menuitem" href="/supplier/apply" onClick={() => setShowUserMenu(false)} className="flex items-center gap-2 rounded-2xl px-3 py-2.5 text-sm text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)]">
                          <Store className="h-4 w-4" /> Sell on MODIT
                        </Link>
                      )}
                      {loggedIn && isStaff && (
                        <Link role="menuitem" href="/admin" onClick={() => setShowUserMenu(false)} className="mt-1 flex items-center gap-2 rounded-2xl px-3 py-2.5 text-sm font-semibold text-[#150726] transition-colors hover:bg-[var(--brand-50)]">
                          <ShieldCheck className="h-4 w-4 text-[#E91E63]" /> Staff Admin Panel
                        </Link>
                      )}
                      {loggedIn && (
                        <>
                          <div className="my-2 border-t border-[var(--border-subtle)]" />
                          <button role="menuitem" type="button" onClick={handleSignOut} className="flex w-full items-center gap-2 rounded-2xl px-3 py-2.5 text-left text-sm font-medium text-[#C2185B] transition-colors hover:bg-[#FCE4EC]">
                            <LogOut className="h-4 w-4" /> Sign out
                          </button>
                        </>
                      )}
                    </div>
                  </div>
              )}
            </div>
          </div>

          {/* Mobile: search + cart + menu */}
          <div className="flex items-center gap-1 lg:hidden ml-auto">
            <button
              type="button"
              onClick={() => setShowMobileSearch(true)}
              className="touch-target md:hidden rounded-full text-white/70 hover:bg-white/10 hover:text-white transition-colors"
              aria-label="Search"
            >
              <Search className="h-5 w-5" />
            </button>
            <button onClick={() => openDrawer()} className="relative touch-target rounded-full text-white/70 hover:bg-white/10 hover:text-white transition-colors" aria-label="Open cart">
              <ShoppingCart className="h-5 w-5" />
              {shownCartCount > 0 && (
                <span className="absolute right-0 top-0 flex min-h-[16px] min-w-[16px] items-center justify-center rounded-full bg-[#E91E63] px-1 text-tiny font-bold text-white shadow-lg shadow-pink-500/30">
                  {cartCount > 99 ? "99+" : cartCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setShowMobileMenu((value) => !value)}
              className="touch-target rounded-full border border-white/15 text-white/70 hover:bg-white/10 hover:text-white transition-colors"
              aria-label="Toggle navigation"
            >
              {showMobileMenu ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </header>

      <SaleBanner />

      {showMobileMenu && (
        <div className="fixed inset-0 z-modal lg:hidden animate-fade-in">
          <button type="button" className="absolute inset-0 bg-[rgba(20,23,31,0.42)]" onClick={() => setShowMobileMenu(false)} aria-label="Close navigation" />
          <aside className="relative flex h-full w-[86vw] max-w-sm flex-col bg-white shadow-[var(--shadow-xl)] animate-drawer-in">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-4">
                <div className="flex items-center gap-3">
                  <ModitLogo className="h-[38px] w-auto" />
                </div>
                <button type="button" onClick={() => setShowMobileMenu(false)} aria-label="Close menu" className="rounded-full p-2 text-[var(--text-secondary)]">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="p-4">
                {!loggedIn && (
                  <Link href="/auth" onClick={() => setShowMobileMenu(false)} className="btn-gold w-full justify-center">
                    Sign in
                  </Link>
                )}
                <div className="mt-4 grid gap-2">
                  {megaMenuItems.map((category) => (
                    <Link
                      key={category.slug}
                      href={`/products?category=${category.slug}`}
                      onClick={() => setShowMobileMenu(false)}
                      className="flex items-center gap-3 rounded-2xl border border-[var(--border-subtle)] px-3 py-3 text-sm font-medium text-[var(--text)]"
                    >
                      <CategoryTileIcon slug={category.slug} className="h-5 w-5 flex-shrink-0 text-[#2D1B69]" />
                      <span className="flex-1">{category.name}</span>
                      <ChevronRight className="h-4 w-4 text-[var(--text-muted)]" />
                    </Link>
                  ))}
                </div>
                <div className="mt-6 rounded-[24px] bg-[var(--brand-50)] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--text-muted)]">Quick access</p>
                  <div className="mt-3 grid gap-2">
                    <Link href={loggedIn ? "/dashboard" : "/auth"} onClick={() => setShowMobileMenu(false)} className="rounded-2xl bg-white px-3 py-2 text-sm font-medium text-[var(--text)]">{loggedIn ? "Dashboard" : "Sign in"}</Link>
                    <Link href="/orders" onClick={() => setShowMobileMenu(false)} className="rounded-2xl bg-white px-3 py-2 text-sm font-medium text-[var(--text)]">Orders</Link>
                    <Link href="/wishlist" onClick={() => setShowMobileMenu(false)} className="rounded-2xl bg-white px-3 py-2 text-sm font-medium text-[var(--text)]">Wishlist</Link>
                    {loggedIn && <Link href="/notifications" onClick={() => setShowMobileMenu(false)} className="rounded-2xl bg-white px-3 py-2 text-sm font-medium text-[var(--text)]">Notifications</Link>}
                    {loggedIn && (isSupplier || isStaff) ? (
                      <Link href="/supplier" onClick={() => setShowMobileMenu(false)} className="rounded-2xl bg-white px-3 py-2 text-sm font-medium text-[var(--text)]">Supplier Hub</Link>
                    ) : (
                      <Link href="/supplier/apply" onClick={() => setShowMobileMenu(false)} className="rounded-2xl bg-white px-3 py-2 text-sm font-medium text-[var(--text)]">Sell on MODIT</Link>
                    )}
                    {loggedIn && isStaff && (
                      <Link href="/admin" onClick={() => setShowMobileMenu(false)} className="rounded-2xl bg-white px-3 py-2 text-sm font-semibold text-[#C2185B]">Staff Admin Panel</Link>
                    )}
                    {loggedIn && (
                      <button type="button" onClick={handleSignOut} className="rounded-2xl bg-white px-3 py-2 text-left text-sm font-medium text-[#C2185B]">Sign out</button>
                    )}
                  </div>
                </div>
              </div>
            </aside>
        </div>
      )}

      {(showSearch || showMobileSearch) && (
        <div className="fixed inset-0 z-modal flex flex-col lg:hidden animate-fade-in" style={{ background: "rgba(21,7,38,0.97)" }}>
            <div className="flex items-center gap-3 px-4 pt-4 pb-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-white/40" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") submitSearch(); else if (e.key === "Escape") { setShowMobileSearch(false); setShowSearch(false); setSearchQuery(""); } }}
                  placeholder={searchHint}
                  autoFocus
                  className="w-full h-12 rounded-xl bg-white/10 border border-white/10 pl-10 pr-10 text-body-lg text-white placeholder:text-white/40 focus:outline-none focus:border-[#7CB518] transition-colors"
                />
                {searchQuery && (
                  <button onClick={() => setSearchQuery("")} aria-label="Clear search"
className="absolute right-3 top-1/2 -translate-y-1/2 text-white/40 hover:text-white/70">
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <button onClick={() => { setShowSearch(false); setShowMobileSearch(false); setSearchQuery(""); }} className="text-white/60 hover:text-white text-body-md font-semibold">Cancel</button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
              {searchResults.length > 0 ? (
                <div className="space-y-1">
                  {searchResults.map((product) => (
                    <Link
                      key={product.id}
                      href={`/products/${product.slug || product.id}`}
                      onClick={() => { setShowSearch(false); setShowMobileSearch(false); setSearchQuery(""); }}
                      className="flex items-center gap-3 rounded-xl px-3 py-3 transition-colors hover:bg-white/5"
                    >
                      <div className="product-thumb-blend relative h-10 w-10 overflow-hidden rounded-lg bg-[#F8F6FC] p-0.5 flex-shrink-0 flex items-center justify-center">
                        <ImageGuard src={product.images?.[0]} alt={product.name} fill sizes="40px" draggable={false} className="object-contain p-0.5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="truncate text-body-sm font-semibold text-white">
                          <HighlightedText text={product.name} query={searchQuery} />
                        </p>
                        <p className="text-micro text-white/40">{product.category}</p>
                      </div>
                      <p className="text-body-sm font-bold text-[#7CB518] flex-shrink-0">₹{product.price.toLocaleString("en-IN")}</p>
                    </Link>
                  ))}
                  <button
                    onClick={() => submitSearch()}
                    className="w-full mt-2 py-3 rounded-xl bg-[#7CB518]/10 text-[#7CB518] text-body-sm font-bold hover:bg-[#7CB518]/20 transition-colors"
                  >
                    View all results →
                  </button>
                </div>
              ) : searchQuery.length >= 2 ? (
                <div className="py-16 text-center">
                  <Search className="h-8 w-8 text-white/20 mx-auto mb-3" />
                  <p className="text-body-sm text-white/50">No products found for &quot;{searchQuery}&quot;</p>
                  <p className="text-micro text-white/30 mt-1">Try searching for cement, paint, or lighting</p>
                </div>
              ) : (
                <div className="space-y-6 pt-2">
                  <div>
                    <p className="text-micro font-bold text-white/30 uppercase tracking-wider mb-3">Popular</p>
                    <div className="flex flex-wrap gap-2">
                      {["Cement", "TMT Bars", "Paint", "Tiles", "Plywood", "LED Lights"].map((term) => (
                        <button
                          key={term}
                          onClick={() => { setSearchQuery(term); }}
                          className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-caption text-white/60 hover:border-[#7CB518]/40 hover:text-[#7CB518] transition-colors"
                        >
                          {term}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="text-micro font-bold text-white/30 uppercase tracking-wider mb-3">Categories</p>
                    <div className="space-y-1">
                      {categories.slice(0, 6).map((cat) => (
                        <Link
                          key={cat.slug}
                          href={`/products?category=${cat.slug}`}
                          onClick={() => { setShowSearch(false); setShowMobileSearch(false); setSearchQuery(""); }}
                          className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-white/5 transition-colors"
                        >
                          <CategoryTileIcon slug={cat.slug} className="h-5 w-5 flex-shrink-0 text-[#7CB518]" />
                          <span className="text-body-sm text-white/60">{cat.name}</span>
                        </Link>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
        </div>
      )}

      {/* Content clearance derives from the chrome stack: tab bar + stable
          gesture-nav inset — 3-button Android nav no longer swallows content. */}
      <main className="fx-page market-container min-h-[60vh] py-6 pb-6 lg:pb-8">{children}</main>

      <SiteFooter />

      <PushNotificationPrompt />
      <ComparisonBar />
      <BottomNav />
      <CartDrawer />
    </div>
  );
}
