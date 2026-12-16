// Every app icon the browser, the phone's home screen and notifications use,
// in one place. To change the app's icon, change this file (or the build
// setting below), nothing else.
//
// Two sets exist:
// - "harmony": the Harmony rings mark in public/branding/pwa/, drawn from
//   docs/BRAND_IDENTITY.md. Approved by the founder on 14 Dec 2026; the
//   default. It matches the mark the landing page and the app already show.
// - "lotus": the gold lotus in public/icons/, the icon before 14 Dec. Kept
//   only to roll back: its built-in words get clipped by iPhone corners and
//   Android's round mask.
//
// Pick the set at build time with NEXT_PUBLIC_BRAND_ICONS=lotus (default
// "harmony"). Each set lives at its own URLs, so a switch never meets an old
// copy in a browser or service worker cache. The service worker reads the
// notification icon from the manifest, so it follows the switch too.
//
// To swap in a newly approved logo: export the PNGs at the sizes below into
// a new folder (scripts/make-brand-icons.mjs does this from one SVG), add a
// set here that points at it and make it the default.

export type BrandIconSet = {
  /** 192×192, any purpose. Also the notification icon. */
  icon192: string;
  /** 512×512, any purpose. */
  icon512: string;
  /** 512×512 with the mark inside the central safe zone (Android masks). */
  maskable512: string;
  /** 180×180 for the iPhone home screen. */
  apple180: string;
  /** Small browser-tab icons, if the set has them. */
  favicons: { url: string; size: number }[];
  /** Colour behind the icon while the installed app opens. */
  splashBackground: string;
};

const SETS = {
  lotus: {
    icon192: "/icons/icon-192.png",
    icon512: "/icons/icon-512.png",
    maskable512: "/icons/icon-maskable-512.png",
    apple180: "/icons/apple-touch-icon.png",
    favicons: [],
    splashBackground: "#faf7f2",
  },
  harmony: {
    icon192: "/branding/pwa/icon-192.png",
    icon512: "/branding/pwa/icon-512.png",
    maskable512: "/branding/pwa/icon-maskable-512.png",
    apple180: "/branding/pwa/apple-touch-icon-180.png",
    favicons: [
      { url: "/branding/pwa/favicon-16.png", size: 16 },
      { url: "/branding/pwa/favicon-32.png", size: 32 },
      { url: "/branding/pwa/favicon-48.png", size: 48 },
    ],
    splashBackground: "#faf7f2",
  },
} satisfies Record<string, BrandIconSet>;

export type BrandIconSetName = keyof typeof SETS;

export const brandIconSetName: BrandIconSetName = process.env.NEXT_PUBLIC_BRAND_ICONS === "lotus" ? "lotus" : "harmony";

export const brandIcons: BrandIconSet = SETS[brandIconSetName];
