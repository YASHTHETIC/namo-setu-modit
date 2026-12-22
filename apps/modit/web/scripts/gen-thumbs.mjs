/**
 * Generates 640px WebP thumbnails for every catalog image into
 * public/thumbs/products/** (mirrored paths). Cards/list views serve these
 * via ImageGuard (see components/product-thumb.tsx); PDP zoom keeps the
 * originals. Originals avg ~184KB PNG; thumbs land ~20-30KB — the single
 * biggest first-load win on the 2-vCPU VPS (optimizer stays bypassed).
 * Idempotent: skips thumbs newer than their source. Run after adding
 * catalog images:  node scripts/gen-thumbs.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const srcRoot = path.join(webRoot, "public", "products");
const outRoot = path.join(webRoot, "public", "thumbs", "products");
const WIDTH = 640;
const QUALITY = 72;

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (/\.(png|jpe?g|webp)$/i.test(entry.name)) out.push(full);
  }
  return out;
}

const files = walk(srcRoot);
let made = 0, skipped = 0, failed = 0, bytes = 0;
for (const file of files) {
  const rel = path.relative(srcRoot, file).replace(/\.(png|jpe?g|webp)$/i, ".webp");
  const out = path.join(outRoot, rel);
  try {
    if (fs.existsSync(out) && fs.statSync(out).mtimeMs >= fs.statSync(file).mtimeMs) {
      skipped++;
      continue;
    }
    fs.mkdirSync(path.dirname(out), { recursive: true });
    await sharp(file).rotate().resize({ width: WIDTH, withoutEnlargement: true }).webp({ quality: QUALITY }).toFile(out);
    made++;
    bytes += fs.statSync(out).size;
  } catch (err) {
    failed++;
    console.error("thumb failed:", path.relative(webRoot, file), String(err?.message || err).slice(0, 120));
  }
}
console.log(`thumbs: made=${made} skipped=${skipped} failed=${failed} new-bytes=${(bytes / 1024 / 1024).toFixed(1)}MB`);
