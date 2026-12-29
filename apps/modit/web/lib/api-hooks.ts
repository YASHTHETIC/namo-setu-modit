"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useProducts as useApiProducts, useProduct as useApiProduct, useCategories as useApiCategories, useBrands as useApiBrands, useUnits as useApiUnits } from "./modit-api";
import { resolveProduct } from "./pricing";
import type { Product, Category } from "./product-data";

// The 1.45MB static catalog used to ride in every page's JS bundle via this
// module. It now loads lazily (dynamic import) only as an offline/low-data
// fallback — live API rows carry everything rendering needs. Hooks call
// useStaticReady() so fallback-dependent renders refresh once it lands.
type StaticCatalogModule = typeof import("./product-data");
let staticModCache: StaticCatalogModule | null = null;
let staticLoadPromise: Promise<StaticCatalogModule> | null = null;

export function preloadStaticCatalog(): Promise<StaticCatalogModule> {
  if (staticModCache) return Promise.resolve(staticModCache);
  staticLoadPromise ??= import("./product-data").then((m) => {
    staticModCache = m;
    return m;
  });
  return staticLoadPromise;
}

const dynStatic = () => staticModCache;
const dynProducts = (): Product[] => staticModCache?.products ?? [];
const dynCategories = (): Category[] => (staticModCache?.categories ?? []) as Category[];

function useStaticReady(): boolean {
  const [ready, setReady] = useState(() => staticModCache !== null);
  useEffect(() => {
    if (staticModCache) {
      setReady(true);
      return;
    }
    let live = true;
    // Deferred: live API rows render first paint; the static fallback
    // catalog (offline/low-data insurance) arrives well after the critical
    // browsing window. Parsing its 1.2MB chunk on the first idle tick used
    // to compete with scroll/rail rendering on low-end phones — hold it
    // back 8s, then idle-load. Explicit preloads (search focus) still
    // fetch it immediately on demand.
    const load = () => {
      void preloadStaticCatalog().then(() => {
        if (live) setReady(true);
      });
    };
    let idleId: number | undefined;
    const t = setTimeout(() => {
      const ric = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
      if (typeof ric === "function") {
        idleId = ric(load, { timeout: 10000 });
      } else {
        load();
      }
    }, 8000);
    return () => {
      live = false;
      clearTimeout(t);
      if (idleId !== undefined) {
        (window as Window & { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(idleId);
      }
    };
  }, []);
  return ready;
}

const fastQueryOpts = { retry: false, staleTime: 30_000, gcTime: 60_000 } as const;

function isArray(a: unknown): a is unknown[] {
  return Array.isArray(a);
}

function slugify(s: string): string {
  return s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

function parseSpecs(specJson: unknown): Record<string, string> {
  if (!specJson || typeof specJson !== "string") return {};
  try {
    const v = JSON.parse(specJson);
    if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, string>;
  } catch { /* free-text specs stay out of the table */ }
  return {};
}

/** Imported catalog rows sometimes carry HTML entities — decode for display. */
function cleanName(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface CatalogLookups {
  categoriesById: Record<string, { name: string; slug: string }>;
  brandsById: Record<string, { name: string; slug: string }>;
  unitsById: Record<string, { name: string; code: string; symbol: string | null }>;
}

/**
 * Flat `ProductRead` rows carry only `category_id` / `brand_id` / `unit_id`
 * UUIDs. Resolve them through the catalog dictionaries so counts, filters
 * and brand/unit labels work even when the list endpoint has not been
 * upgraded to enriched rows yet. Enriched rows (nested objects) always win;
 * lookups are a pure fallback. Query keys match the shared hooks, so
 * react-query dedupes — no duplicate requests.
 */
export function useCatalogLookups(): CatalogLookups {
  const { data: rawCategories } = useApiCategories();
  const { data: rawBrands } = useApiBrands();
  const { data: rawUnits } = useApiUnits();

  return useMemo(() => {
    const categoriesById: CatalogLookups["categoriesById"] = {};
    if (isArray(rawCategories)) {
      for (const c of rawCategories as any[]) {
        if (c?.id && c?.slug) categoriesById[String(c.id)] = { name: String(c.name ?? c.slug), slug: String(c.slug) };
      }
    }
    const brandsById: CatalogLookups["brandsById"] = {};
    if (isArray(rawBrands)) {
      for (const b of rawBrands as any[]) {
        if (b?.id && b?.slug) brandsById[String(b.id)] = { name: String(b.name ?? b.slug), slug: String(b.slug) };
      }
    }
    const unitsById: CatalogLookups["unitsById"] = {};
    if (isArray(rawUnits)) {
      for (const u of rawUnits as any[]) {
        if (u?.id) unitsById[String(u.id)] = { name: String(u.name ?? ""), code: String(u.code ?? ""), symbol: (u.symbol as string | null) ?? null };
      }
    }
    return { categoriesById, brandsById, unitsById };
  }, [rawCategories, rawBrands, rawUnits]);
}

/**
 * Backend list rows are ProductDetailRead (enriched: brand/category/unit/
 * gst/images nested); older cached rows may be flat ProductRead (ids only).
 * The storefront renders the static `Product` shape, so map here — the
 * single place every listing page funnels through. Never let an unmapped
 * row through: `price===undefined` wipes the whole grid because the
 * price-range filter (`p.price >= 0`) is false for every row.
 */
export function mapApiProductToFrontend(p: any, lookups?: CatalogLookups): Product | null {
  if (!p || typeof p !== "object" || !p.id || !p.name) return null;
  const priceRaw = p.list_price ?? p.price;
  const price = Number(priceRaw);
  if (!Number.isFinite(price)) return null;
  const mrpRaw = p.mrp ?? priceRaw;
  const mrp = Number(mrpRaw);
  const safeMrp = Number.isFinite(mrp) ? mrp : price;

  const lookupBrand = (p.brand_id != null && lookups?.brandsById[String(p.brand_id)]) || null;
  const lookupCategory = (p.category_id != null && lookups?.categoriesById[String(p.category_id)]) || null;
  const lookupUnit = (p.unit_id != null && lookups?.unitsById[String(p.unit_id)]) || null;

  let brandName: string | null =
    p.brand?.name ?? (typeof p.brand === "string" ? p.brand : null) ?? lookupBrand?.name ?? null;
  let brandSlug: string | null =
    p.brand?.slug ?? lookupBrand?.slug ?? (brandName ? slugify(brandName) : null);
  let categoryName: string =
    p.category?.name ?? (typeof p.category === "string" ? p.category : null) ?? lookupCategory?.name ?? "";
  let categorySlug: string =
    p.category?.slug ?? lookupCategory?.slug ?? (categoryName ? slugify(categoryName) : "") ?? "";
  let subName: string | null =
    p.sub_category?.name ?? p.subCategory ?? (typeof p.sub_category === "string" ? p.sub_category : null) ?? null;
  let subSlug: string | null =
    p.sub_category?.slug ?? p.subCategorySlug ?? (subName ? slugify(subName) : null);
  // Permanent fallback: static catalog shares SKUs with the server rows.
  // If links/names are missing server-side, borrow the static taxonomy so
  // counts and filters never silently go empty for real products.
  if (!categorySlug || !subSlug) {
    const staticMatch =
      dynProducts().find((s) => p.sku && s.sku === p.sku) ??
      dynProducts().find((s) => s.slug === p.slug);
    if (staticMatch) {
      if (!categorySlug) {
        categorySlug = staticMatch.categorySlug;
        categoryName = staticMatch.category;
      }
      if (!brandSlug && staticMatch.brandSlug) {
        brandSlug = staticMatch.brandSlug;
        brandName = staticMatch.brand ?? brandName;
      }
      if (!subSlug && staticMatch.subCategorySlug) {
        subSlug = staticMatch.subCategorySlug;
        subName = staticMatch.subCategory ?? subName;
      }
    }
  }
  const unitName: string =
    p.unit?.name ?? (typeof p.unit === "string" ? p.unit : null) ?? lookupUnit?.name ?? "";
  const unitCode: string = p.unit?.code ?? lookupUnit?.code ?? p.unitCode ?? "";
  const unitSymbol: string | null = p.unit?.symbol ?? lookupUnit?.symbol ?? p.unitSymbol ?? null;

  const name = cleanName(String(p.name));
  const staticMatch =
    dynProducts().find((s) => p.slug && s.slug === p.slug) ??
    dynProducts().find((s) => p.sku && s.sku === p.sku) ??
    dynProducts().find((s) => s.name && cleanName(s.name).toLowerCase() === name.toLowerCase());

  let images: string[] = [];
  if (Array.isArray(p.images) && p.images.length > 0) {
    if (typeof p.images[0] === "string") {
      images = p.images as string[];
    } else {
      const sorted = [...p.images].sort(
        (a: any, b: any) =>
          Number(b?.is_primary ?? 0) - Number(a?.is_primary ?? 0) ||
          Number(a?.sort_order ?? 0) - Number(b?.sort_order ?? 0)
      );
      images = sorted
        .map((img: any) => (typeof img?.url === "string" && img.url ? img.url : ""))
        .filter(Boolean);
    }
  }

  // The DB seed carries no product_images rows, so API rows arrive
  // imageless. The products exist identically in the static catalog
  // (same slug/sku/name) — borrow their images so cards/rails render.
  // Without an exact row match, diversify: best name-token match in the
  // category, else a deterministic per-product tile — never "first
  // imageable row in category" for every product (that is how the whole
  // Pipes & Tanks rail collapsed to one repeated ball-valve photo).
  if (images.length === 0) {
    if (staticMatch && Array.isArray(staticMatch.images) && staticMatch.images.length > 0) {
      images = [...staticMatch.images];
    } else {
      images = dynStatic()?.fallbackImageFor(name, String(p.slug ?? p.id ?? ""), categorySlug) ?? [];
    }
  }

  // Backend has no tags column — derive search tokens so client-side
  // search (`p.tags.some`) keeps working on API rows.
  const derivedTags = Array.isArray(p.tags) && p.tags.length > 0
    ? (p.tags as string[])
    : [
        categorySlug,
        brandSlug,
        ...name.toLowerCase().split(/[^a-z0-9]+/).filter((t: string) => t.length > 2),
      ].filter(Boolean) as string[];

  return {
    id: String(p.id),
    name,
    slug: String(p.slug ?? p.id),
    sku: String(p.sku ?? ""),
    description: cleanName(String(p.description ?? "")),
    shortDescription: cleanName(String(p.description ?? p.shortDescription ?? "")),
    brand: brandName,
    brandSlug,
    category: categoryName,
    categorySlug,
    subCategory: subName,
    subCategorySlug: subSlug,
    unit: unitName,
    unitCode: String(unitCode),
    unitSymbol,
    price,
    mrp: safeMrp,
    discount: safeMrp > price ? Math.round(((safeMrp - price) / safeMrp) * 100) : (Number(p.discount) || 0),
    bulkPrice: p.bulkPrice ?? null,
    bulkMinQty: p.bulkMinQty ?? null,
    bulkLabel: p.bulkLabel ?? null,
    gstRate: Number(p.gst?.rate_percent ?? p.gstRate ?? 18),
    gstCode: String(p.gst?.code ?? p.gstCode ?? "GST 18%"),
    rating: Number(p.rating ?? 4.5),
    reviewCount: Number(p.reviewCount ?? 0),
    inStock: p.is_active ?? p.inStock ?? true,
    stockLevel: Number(p.stockLevel ?? 999),
    moq: Number(p.moq ?? 1),
    deliveryDays: Number(p.deliveryDays ?? 1),
    freeDelivery: p.freeDelivery ?? true,
    seller: p.seller ?? { name: "MODIT Verified", rating: 4.5, isVerified: true },
    images,
    specifications: p.specifications ?? parseSpecs(p.specification_json),
    features: Array.isArray(p.features) ? p.features : [],
    tags: derivedTags,
    variants: (Array.isArray(p.variants) && p.variants.length > 0) ? p.variants : staticMatch?.variants,
    shades: (Array.isArray(p.shades) && p.shades.length > 0) ? p.shades : staticMatch?.shades,
    hasShades: p.hasShades ?? staticMatch?.hasShades,
    deliveryMinutes: p.deliveryMinutes ?? staticMatch?.deliveryMinutes ?? 60,
    cashbackPercent: p.cashbackPercent ?? staticMatch?.cashbackPercent ?? 0,
    pincodeStock: p.pincodeStock ?? staticMatch?.pincodeStock,
    substitutes: p.substitutes ?? staticMatch?.substitutes,
  };
}

function mapApiCategoryToFrontend(c: any): any {
  if (!c || typeof c !== "object" || !c.slug) return null;
  const staticMatch = dynCategories().find((s) => s.slug === c.slug);
  return {
    id: c.id,
    name: c.name ?? c.slug,
    slug: c.slug,
    description: c.description ?? staticMatch?.description ?? "",
    icon: (c as any).icon ?? staticMatch?.icon ?? c.slug,
    productCount: Number((c as any).product_count ?? (c as any).productCount ?? 0),
    subCategories: Array.isArray((c as any).subCategories) ? (c as any).subCategories : (staticMatch?.subCategories ?? []),
  };
}

export function useProducts(
  params?: { search?: string; category_id?: string; brand_id?: string; category_slug?: string; brand_slug?: string; page?: number; page_size?: number; slim?: boolean },
  options?: { enabled?: boolean },
) {
  const enabled = options?.enabled ?? true;
  const staticReady = useStaticReady();
  const apiQuery = useApiProducts(params, { enabled });
  const lookups = useCatalogLookups();
  const raw = apiQuery.data as Product[] | { items?: unknown[]; did_you_mean?: string | null } | undefined;
  const rawItems = isArray(raw) ? raw : (raw?.items ?? []);
  const didYouMean = isArray(raw) ? null : (raw?.did_you_mean ?? null);
  // Map + drop unusable rows (missing price/name). A non-empty but fully
  // unusable API page must NOT win over the static fallback — that is the
  // exact "0 results with a full DB" failure.
  const apiProducts = useMemo(
    () => rawItems.map((p) => mapApiProductToFrontend(p, lookups)).filter((p): p is Product => p !== null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [apiQuery.data, lookups, staticReady]
  );

  // Seamlessly merge live API products with the full 1,120-product static catalog
  // so buyers can always browse the entire catalog even while seeder syncs.
  const mergedProducts = useMemo(() => {
    void staticReady; // re-merge when the lazy static catalog lands
    const apiMap = new Map<string, Product>();
    for (const p of apiProducts) {
      if (p.slug) apiMap.set(p.slug.toLowerCase(), p);
      if (p.sku) apiMap.set(p.sku.toLowerCase(), p);
      apiMap.set(p.id.toLowerCase(), p);
    }

    const seenIds = new Set<string>();
    const combined: Product[] = [];

    // Walk full catalog: enriched live API data wins if present, otherwise catalog item
    for (const sp of dynProducts()) {
      const match =
        (sp.slug && apiMap.get(sp.slug.toLowerCase())) ||
        (sp.sku && apiMap.get(sp.sku.toLowerCase())) ||
        apiMap.get(sp.id.toLowerCase());

      const chosen = match ?? sp;
      if (!seenIds.has(chosen.id)) {
        seenIds.add(chosen.id);
        combined.push(resolveProduct(chosen));
      }
    }

    // Add any server-exclusive products
    for (const ap of apiProducts) {
      if (!seenIds.has(ap.id)) {
        seenIds.add(ap.id);
        combined.push(resolveProduct(ap));
      }
    }

    // Apply query filters
    let result = combined;
    if (params?.search) {
      // Typo tolerance: when the API corrected the query (did_you_mean), the
      // client-side filter must use the CORRECTED term — filtering by the
      // raw misspelling ("cemnt") emptied the results page even though the
      // API returned the right product.
      const corrected = didYouMean ?? params.search;
      const q = corrected.toLowerCase().trim();
      result = result.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.brand?.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.tags?.some((t) => t.toLowerCase().includes(q))
      );
    }
    const catFilter = params?.category_slug || params?.category_id;
    if (catFilter) {
      const catId = catFilter.toLowerCase();
      result = result.filter(
        (p) => p.categorySlug.toLowerCase() === catId || p.category.toLowerCase() === catId
      );
    }
    const brandFilter = params?.brand_slug || params?.brand_id;
    if (brandFilter) {
      const brandId = brandFilter.toLowerCase();
      result = result.filter((p) => p.brandSlug?.toLowerCase() === brandId);
    }

    return result;
  }, [apiProducts, params?.search, didYouMean, params?.category_slug, params?.category_id, params?.brand_slug, params?.brand_id, staticReady]);

  const fallbackQuery = useQuery({
    queryKey: ["fallback", "products", params],
    queryFn: () => mergedProducts,
    ...fastQueryOpts,
    enabled: enabled && (apiQuery.isError || (apiQuery.isSuccess && apiProducts.length === 0)),
  });

  if (apiQuery.isSuccess) {
    return { ...apiQuery, data: mergedProducts, didYouMean, isFromApi: true };
  }
  if (fallbackQuery.isSuccess) {
    return { ...apiQuery, data: fallbackQuery.data, didYouMean: null, isFromApi: false, isSuccess: true, isPending: false };
  }
  return { ...apiQuery, data: mergedProducts, didYouMean: null, isFromApi: false };
}

export function useProduct(productId: string | undefined) {
  useStaticReady();
  const apiQuery = useApiProduct(productId);
  const lookups = useCatalogLookups();
  const rawProduct = apiQuery.data as unknown;
  const apiProduct = (Array.isArray(rawProduct) ? null : mapApiProductToFrontend(rawProduct as any, lookups)) ?? undefined;
  const resolvedApiProduct = apiProduct ? resolveProduct(apiProduct) : undefined;

  const findStatic = (id: string | undefined) => {
    if (!id) return null;
    const s = dynStatic()?.getProductById(id) ?? dynProducts().find((p) => p.slug === id);
    return s ? resolveProduct(s) : null;
  };
  const fallbackQuery = useQuery({
    queryKey: ["fallback", "product", productId],
    queryFn: () => findStatic(productId),
    ...fastQueryOpts,
    enabled: apiQuery.isError || (apiQuery.isSuccess && !resolvedApiProduct),
  });

  if (apiQuery.isSuccess && resolvedApiProduct) {
    return { ...apiQuery, data: resolvedApiProduct, isFromApi: true };
  }
  if (fallbackQuery.isSuccess) {
    return { ...apiQuery, data: fallbackQuery.data, isFromApi: false, isSuccess: true, isPending: false };
  }
  return { ...apiQuery, data: findStatic(productId), isFromApi: false };
}

export function useCategories() {
  useStaticReady();
  const apiQuery = useApiCategories();
  const rawCategories = isArray(apiQuery.data) ? (apiQuery.data as unknown[]) : [];
  const apiCategories = rawCategories
    .map(mapApiCategoryToFrontend)
    .filter((c): c is Category => c !== null);
  // Order must be deterministic across server and client: SSR renders the
  // curated static order, while a fast local API can answer before hydration
  // finishes and return a different order — React then reports a hydration
  // mismatch. Rank live categories into the curated order (new/unknown ones
  // appended, slug-sorted) so both sources render identically.
  if (apiCategories.length > 0) {
    const rank = new Map(dynCategories().map((c, i) => [c.slug, i]));
    apiCategories.sort((a, b) => {
      const ra = rank.get(a.slug) ?? Number.MAX_SAFE_INTEGER;
      const rb = rank.get(b.slug) ?? Number.MAX_SAFE_INTEGER;
      return ra !== rb ? ra - rb : a.slug.localeCompare(b.slug);
    });
  }

  const fallbackQuery = useQuery({
    queryKey: ["fallback", "categories"],
    queryFn: async () => (await preloadStaticCatalog()).categories as unknown as Category[],
    ...fastQueryOpts,
    enabled: apiQuery.isError || (apiQuery.isSuccess && apiCategories.length === 0),
  });

  if (apiQuery.isSuccess && apiCategories.length > 0) {
    return { ...apiQuery, data: apiCategories, isFromApi: true };
  }
  if (fallbackQuery.isSuccess) {
    return { ...apiQuery, data: fallbackQuery.data, isFromApi: false, isSuccess: true, isPending: false };
  }
  return { ...apiQuery, data: dynCategories(), isFromApi: false };
}

export function useSearchProducts(query: string) {
  useStaticReady();
  // Debounce network search: instant local results while typing,
  // one API request 150ms after the user pauses.
  const [debounced, setDebounced] = useState(query);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), 150);
    return () => clearTimeout(t);
  }, [query]);
  const apiQuery = useApiProducts(debounced ? { search: debounced } : undefined);
  const lookups = useCatalogLookups();
  const raw = apiQuery.data as unknown;
  const rawItems: unknown[] = isArray(raw) ? raw : (((raw as any)?.items ?? []) as unknown[]);
  const apiResults = rawItems
    .map((p) => mapApiProductToFrontend(p, lookups))
    .filter((p): p is Product => p !== null);

  const fallbackResults = query.length >= 2 ? (dynStatic()?.searchProducts(query) ?? []) : [];

  if (apiQuery.isSuccess && apiResults.length > 0) {
    return { data: apiResults.slice(0, 8), isFromApi: true };
  }
  return { data: fallbackResults.slice(0, 8), isFromApi: false };
}

export type { Product, Category };
