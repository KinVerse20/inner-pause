"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { getAccount, subscribeAccount } from "@/lib/account-store";
import { analyticsEnabled, identify, loadMetaPixel, loadPostHog, trackPageView } from "@/lib/analytics";

// Starts the Meta Pixel and PostHog (lib/analytics.ts) when their keys are
// set, sends a page view on every route change, and joins visits to the
// signed in account by its id. Does nothing at all without the keys.
export function AnalyticsAgent() {
  const pathname = usePathname();

  useEffect(() => {
    if (!analyticsEnabled()) return;
    loadMetaPixel();
    loadPostHog();
    let last: string | null | undefined;
    const sync = () => {
      const id = getAccount()?.id ?? null;
      if (id === last) return;
      // Only reset on a real sign out, not on the first read.
      if (id || last) identify(id);
      last = id;
    };
    sync();
    return subscribeAccount(sync);
  }, []);

  useEffect(() => {
    if (pathname) trackPageView(pathname);
  }, [pathname]);

  return null;
}
