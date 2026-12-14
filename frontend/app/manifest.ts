import type { MetadataRoute } from "next";
import { brandIcons } from "@/lib/brand-assets";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "The Inner Pause",
    short_name: "The Inner Pause",
    description: "Guided reflective expression, emotional insight and personalised reset sessions.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: brandIcons.splashBackground,
    theme_color: "#faf7f2",
    orientation: "portrait",
    icons: [
      { src: brandIcons.icon192, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: brandIcons.icon512, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: brandIcons.maskable512, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
