import type { NextConfig } from "next";

// Same-origin /api/* forwarding to the backend. The frontend uses a relative
// API base; on Vercel (or when MODIT_API_ORIGIN is exported at build time,
// as DEPLOY.md does on the VPS) this rewrite connects the app to the API.
// On the VPS, nginx proxies /api/ directly so this never triggers there.
//
// FALLBACK IS DELIBERATELY SAFE: only Vercel deployments (which always run
// behind the real API) may default to https://api.modit.in. Anywhere else
// (local QA, self-hosted build without env) defaults to the local stack —
// a bare "https://api.modit.in" fallback once baked a LOCAL build to PROD
// and silently created live orders while testing.
const API_ORIGIN =
  process.env.MODIT_API_ORIGIN ||
  (process.env.VERCEL ? "https://api.modit.in" : "http://127.0.0.1:8000");

// Build-time trap: fail a production build that would bake the public API
// into the renderer unless it is genuinely a Vercel deployment. Keeps the
// "test site quietly talking to prod" class of accident out of reach.
function assertSafeApiOrigin() {
  if (
    API_ORIGIN.startsWith("https://api.modit.in") &&
    process.env.NODE_ENV === "production" &&
    !process.env.VERCEL
  ) {
    throw new Error(
      "Refusing to bake https://api.modit.in into a non-Vercel production build. " +
        "Set MODIT_API_ORIGIN explicitly, or deploy on Vercel.",
    );
  }
}
assertSafeApiOrigin();

// Baseline CSP: 'unsafe-inline' scripts/styles are required by Next.js RSC
// hydration inline payloads and Tailwind-injected styles; Razorpay hosts are
// allow-listed for the checkout widget (script + iframe + analytics). This
// still blocks every other remote script/unknown frame if a catalog string
// ever breaks out of a sink.
//
// connect-src must keep listing the absolute API host: a deploy that builds
// with NEXT_PUBLIC_API_BASE_URL=https://api.modit.in (instead of the
// same-origin /api/v1 + rewrite) talks to the API cross-origin, and blocking
// it there broke every client call — checkout, login, coupons ("Failed to
// fetch"). The same-origin base remains the preferred setup; this is the
// belt-and-braces entry for builds that override it.
// cdn.razorpay.com serves the risk-detection bundle and widget assets.
const DEV_CSP_EXTRA =
  process.env.NODE_ENV === "development" ? " 'unsafe-eval' 'wasm-unsafe-eval'" : "";
const DEV_CONNECT_EXTRA =
  process.env.NODE_ENV === "development"
    ? " http://localhost:8000 http://127.0.0.1:8000 ws://localhost:* ws://127.0.0.1:*"
    : "";

const CSP = [
  "default-src 'self'",
  // blob: + wasm-unsafe-eval: Tesseract.js OCR worker (lazy, on-device slip reading)
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:${DEV_CSP_EXTRA} https://checkout.razorpay.com https://cdn.razorpay.com`,
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline' https://cdn.razorpay.com",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https://cdn.razorpay.com",
  `connect-src 'self' https://api.modit.in https://api.razorpay.com https://lumberjack.razorpay.com https://cdn.jsdelivr.net${DEV_CONNECT_EXTRA}`,
  "frame-src https://api.razorpay.com https://checkout.razorpay.com",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const nextConfig: NextConfig = {
  transpilePackages: ["@foundation/ui", "@foundation/utils", "@foundation/api-client"],
  poweredByHeader: false,
  compress: true,
  reactStrictMode: true,
  // Next 16 blocks cross-origin dev resources (HMR) by default; allow the
  // local QA origins explicitly so `next dev` hot-reload works on 127.0.0.1.
  allowedDevOrigins: ["localhost", "127.0.0.1"],
  // Baseline security headers for every response (nginx adds TLS/HSTS
  // upstream on the VPS; these apply wherever the app is served).
  async headers() {
    return [
      {
        source: "/thumbs/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=86400" },
        ],
      },
      {
        source: "/products/:path(.*\\.(?:png|jpe?g|webp|svg|gif|ico|avif|PNG|JPE?G|WEBP))",
        headers: [
          { key: "Cache-Control", value: "public, max-age=604800" },
        ],
      },
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          { key: "Content-Security-Policy", value: CSP },
          // geolocation=(self) — the header location picker uses GPS
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
        ],
      },
    ];
  },
  images: {
    // Product images are served as originals (CSS-sized in fixed tiles):
    // on the 2-vCPU VPS the optimizer's sharp jobs saturated the box and
    // blanked tiles for 15-20s at a time. nginx serves /products/* from
    // disk with 7d browser cache; originals avg ~184KB and load lazily.
    unoptimized: true,
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "res.cloudinary.com" },
    ],
    formats: ["image/webp"],
    // Pruned to sizes/qualities the UI actually requests — every extra
    // bucket is another sharp job on a 2-vCPU box (cold-cache melt).
    deviceSizes: [640, 1080, 1920],
    imageSizes: [64, 128, 256, 384, 512],
    qualities: [75, 85, 92],
    minimumCacheTTL: 60 * 60 * 24 * 30,
  },
  experimental: {
    optimizePackageImports: ["lucide-react", "motion"],
  },
  async redirects() {
    return [
      // Removed buyer pages - managed in admin only
      { source: "/inventory", destination: "/admin/products", permanent: false },
      { source: "/suppliers", destination: "/admin/suppliers", permanent: false },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${API_ORIGIN}/api/:path*`,
      },
      {
        // Play Store / Digital Asset Links — dot-folders are not served from
        // public/ by the Next dev server, so route it to a handler instead.
        source: "/.well-known/assetlinks.json",
        destination: "/assetlinks.json",
      },
    ];
  },
};

export default nextConfig;
