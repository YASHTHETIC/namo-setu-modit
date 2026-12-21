"use client";

import { useState, useEffect } from "react";
import { useRecentlyViewed } from "@/lib/recently-viewed";
import { ProductCard } from "@/widgets/product-card";

export function RecentlyViewed() {
  const [mounted, setMounted] = useState(false);
  const allItems = useRecentlyViewed((s) => s.items);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;

  // Dedupe by SKU (same product may be stored twice via static + API ids).
  const seen = new Set<string>();
  const items = allItems
    .filter(({ product }) => {
      const k = product.sku || product.id;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 6);
  if (items.length === 0) return null;

  return (
    <div className="mt-3 sm:mt-6">
      <h2 className="section-header px-0 !mb-1 text-body-lg font-extrabold text-[#150726] tracking-tight">Recently Viewed</h2>
      <div className="scroll-rail">
        {items.map(({ product }) => (
          <div key={product.id} className="w-[168px] sm:w-[190px] md:w-[206px] lg:w-[216px] flex-shrink-0">
            <ProductCard product={product} compact />
          </div>
        ))}
      </div>
    </div>
  );
}
