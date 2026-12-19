"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { getPreferences, subscribePreferences } from "@/lib/preferences-store";

// Applies You -> Preferences -> Theme (docs/PRODUCT_FLOW.md §27) to the
// document root. "system" clears the attribute so app/globals.css's
// prefers-color-scheme media query keeps deciding; "light"/"dark" set an
// explicit override (app/globals.css's [data-theme] blocks). Mounted once
// in app/layout.tsx alongside the other cross-cutting providers.
export function ThemeApplier() {
  useEffect(() => {
    const apply = () => {
      const { theme } = getPreferences();
      if (theme === "system") delete document.documentElement.dataset.theme;
      else document.documentElement.dataset.theme = theme;
    };
    apply();
    return subscribePreferences(apply);
  }, []);

  // The colour behind the phone's clock follows the screen showing (the navy
  // player, or a theme chosen here that differs from the phone's).
  const pathname = usePathname();
  useEffect(() => {
    const paint = () => {
      const color = getComputedStyle(document.body).backgroundColor;
      document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
        if (meta.getAttribute("content") !== color) meta.setAttribute("content", color);
      });
    };
    paint();
    // Screens can swap a moment after the address does.
    const later = window.setTimeout(paint, 600);
    const unsubscribe = subscribePreferences(paint);
    const scheme = window.matchMedia("(prefers-color-scheme: dark)");
    scheme.addEventListener("change", paint);
    return () => {
      window.clearTimeout(later);
      unsubscribe();
      scheme.removeEventListener("change", paint);
    };
  }, [pathname]);

  return null;
}
