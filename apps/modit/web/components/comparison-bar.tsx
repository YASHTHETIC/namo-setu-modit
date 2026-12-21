"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { X, GitCompareArrows } from "lucide-react";
import { useComparisonStore } from "@/lib/comparison-store";
import { ImageGuard } from "@/components/product-thumb";

const HIDDEN_ROUTES = ["/checkout", "/payment", "/orders", "/cart"];

export function ComparisonBar() {
  const pathname = usePathname();
  const { items, removeFromCompare, clearCompare } = useComparisonStore();
  // Mount-gated: persisted compare list exists only on the client.
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  if (!mounted || items.length === 0) return null;
  const currentPath = pathname ?? "";
  if (HIDDEN_ROUTES.some((r) => currentPath === r || currentPath.startsWith(`${r}/`))) return null;

  return (
    <div className="dock-compare fixed left-0 right-0 z-40 px-4 pb-2">
      <div className="max-w-[600px] mx-auto bg-[#150726] rounded-2xl border border-white/10 p-3 shadow-2xl shadow-black/30">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 flex-1 min-w-0 overflow-x-auto scrollbar-hide">
            {items.map((product) => (
              <div key={product.id} className="relative flex-shrink-0">
                <div className="product-thumb-blend h-10 w-10 rounded-lg bg-[#F8F6FC] border border-white/25 overflow-hidden p-0.5 flex items-center justify-center">
                  <ImageGuard src={product.images?.[0]} alt={product.name} width={40} height={40} className="h-full w-full object-contain" />
                </div>
                <button
                  onClick={() => removeFromCompare(product.id)}
                  className="absolute -top-1.5 -right-1.5 h-4 w-4 rounded-full bg-[#E91E63] flex items-center justify-center"
                >
                  <X className="h-2.5 w-2.5 text-white" />
                </button>
              </div>
            ))}
            {items.length < 4 && (
              <div className="h-10 w-10 rounded-lg border-2 border-dashed border-white/20 flex items-center justify-center flex-shrink-0">
                <span className="text-tiny text-white/30">+</span>
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <button onClick={clearCompare} className="text-tiny text-white/40 hover:text-[#E91E63] transition-colors">
              Clear
            </button>
            <Link
              href="/compare"
              className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#7CB518] text-white text-micro font-bold hover:bg-[#6A9C14] transition-all"
            >
              <GitCompareArrows className="h-3 w-3" />
              Compare ({items.length})
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
