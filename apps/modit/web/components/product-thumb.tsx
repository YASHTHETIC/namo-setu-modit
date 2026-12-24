"use client";

import Image from "next/image";
import { useState } from "react";
import { Package } from "lucide-react";

/**
 * Catalog original -> pre-generated 640w WebP thumb (scripts/gen-thumbs.mjs,
 * served from public/thumbs/**). Cards render originals at ~184KB avg;
 * thumbs land ~20KB. Non-catalog URLs pass through untouched. The optimizer
 * stays bypassed (unoptimized config) — thumbs are plain static files.
 */
export function thumbUrl(src: string): string {
  if (!src.startsWith("/products/")) return src;
  // Only png/jpg/webp have generated thumbs; avif/svg/etc. serve originals.
  if (!/\.(png|jpe?g|webp)$/i.test(src)) return src;
  return "/thumbs" + src.replace(/\.(png|jpe?g|webp)$/i, ".webp");
}

function PackagePlaceholder({ alt, fill, className = "" }: { alt: string; fill?: boolean; className?: string }) {
  return (
    <div
      role="img"
      aria-label={alt}
      className={`flex items-center justify-center bg-[#F0ECF9] ${fill ? "absolute inset-0" : ""} ${className}`}
    >
      <Package className={className?.includes("h-full") ? "h-1/3 w-1/3 text-[#C9B8E8]" : "h-6 w-6 text-[#C9B8E8]"} />
    </div>
  );
}

/**
 * next/image wrapper that never receives an undefined/unreachable src:
 * next/image throws at runtime on a missing src (product cards with
 * empty persisted payloads used to crash whole pages).
 */
export function ImageGuard({
  src,
  alt,
  className,
  fill = false,
  sizes,
  width,
  height,
  priority,
  loading,
  quality = 85,
  draggable,
  full = false,
}: {
  src?: string | null;
  alt: string;
  className?: string;
  fill?: boolean;
  sizes?: string;
  width?: number;
  height?: number;
  priority?: boolean;
  loading?: "eager" | "lazy";
  quality?: number;
  draggable?: boolean;
  /** Serve the original (PDP zoom/gallery); default serves the 640w thumb. */
  full?: boolean;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [useOriginal, setUseOriginal] = useState(false);
  if (!src || failedSrc === src) {
    return <PackagePlaceholder alt={alt} fill={fill} className={className} />;
  }
  const effectiveSrc = full || useOriginal ? src : thumbUrl(src);
  return (
    <Image
      src={effectiveSrc}
      alt={alt}
      fill={fill || undefined}
      sizes={sizes}
      width={width}
      height={height}
      priority={priority}
      loading={priority ? undefined : loading}
      quality={quality}
      draggable={draggable}
      decoding="async"
      onError={() => {
        // Thumb missing (e.g. freshly uploaded admin image): retry original once.
        if (!full && !useOriginal && effectiveSrc !== src) setUseOriginal(true);
        else setFailedSrc(src);
      }}
      className={className}
    />
  );
}

/**
 * Product thumbnail that never shows an ugly broken-image + alt-text spill.
 * Serves the pre-generated 640w WebP thumb, falls back to the original on
 * error, then to a branded tile.
 */
export function ProductThumb({
  src,
  alt,
  className = "",
}: {
  src?: string | null;
  alt: string;
  className?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [useOriginal, setUseOriginal] = useState(false);

  if (!src || failedSrc === src) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex items-center justify-center bg-[#F0ECF9] ${className}`}
      >
        <Package className="h-6 w-6 text-[#C9B8E8]" />
      </div>
    );
  }

  const effectiveSrc = useOriginal ? src : thumbUrl(src);
  return (
    <Image
      src={effectiveSrc}
      alt={alt}
      width={128}
      height={128}
      sizes="96px"
      quality={75}
      loading="eager"
      decoding="async"
      onError={() => {
        if (!useOriginal && effectiveSrc !== src) setUseOriginal(true);
        else setFailedSrc(src);
      }}
      className={className}
      draggable={false}
    />
  );
}
