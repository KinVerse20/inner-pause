#!/usr/bin/env node
// Makes every app icon the app needs from SVG masters, so a new logo is one
// command away. Then point a set in lib/brand-assets.ts at the output folder.
//
//   node scripts/make-brand-icons.mjs <icon.svg> <out-folder> [maskable.svg] [favicon.svg]
//
// icon.svg      full-bleed square app icon (its own background and corners)
// maskable.svg  same mark kept inside the central ~66% safe zone; Android
//               crops this one to a circle or squircle. Defaults to icon.svg.
// favicon.svg   simpler drawing for 16-48 px browser tabs. Defaults to icon.svg.
//
// Example (the proposed Harmony set):
//   node scripts/make-brand-icons.mjs public/branding/innerpause-icon.svg \
//     public/branding/pwa public/branding/innerpause-icon-maskable.svg \
//     public/branding/favicon.svg

import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const [iconSvg, outDir, maskableSvg = iconSvg, faviconSvg = iconSvg] = process.argv.slice(2);
if (!iconSvg || !outDir) {
  console.error("Usage: node scripts/make-brand-icons.mjs <icon.svg> <out-folder> [maskable.svg] [favicon.svg]");
  process.exit(1);
}

const outputs = [
  { source: iconSvg, file: "icon-192.png", size: 192 },
  { source: iconSvg, file: "icon-512.png", size: 512 },
  { source: maskableSvg, file: "icon-maskable-512.png", size: 512 },
  { source: iconSvg, file: "apple-touch-icon-180.png", size: 180, flatten: true },
  { source: faviconSvg, file: "favicon-16.png", size: 16 },
  { source: faviconSvg, file: "favicon-32.png", size: 32 },
  { source: faviconSvg, file: "favicon-48.png", size: 48 },
];

await mkdir(outDir, { recursive: true });
for (const { source, file, size, flatten } of outputs) {
  const svg = await readFile(source);
  // Render large and scale down so thin rings stay smooth at small sizes.
  let image = sharp(svg, { density: Math.max(72, Math.ceil((72 * size * 2) / 512)) }).resize(size, size);
  // iOS paints a transparent home-screen icon on black: give it a background
  // (ICON_BACKGROUND, default the brand navy).
  if (flatten) image = image.flatten({ background: process.env.ICON_BACKGROUND || "#1D1B4C" });
  await image.png({ compressionLevel: 9 }).toFile(path.join(outDir, file));
  console.log(`${file}  ${size}×${size}  from ${path.basename(source)}`);
}
