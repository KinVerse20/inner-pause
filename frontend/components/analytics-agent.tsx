"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { getAccount, subscribeAccount } from "@/lib/account-store";
import { identify, loadTrackingConfig, startThirdParties, track, trackPageView } from "@/lib/analytics";
import { isStandalone } from "@/lib/install-prompt";

// Starts analytics (lib/analytics.ts): reads the server's tracking settings,
// counts the app being opened (as the installed app or in a browser) and
// each route change, starts Meta and PostHog only where and when allowed,
// and joins PostHog visits to the signed in account by its id.
export function AnalyticsAgent() {
  const pathname = usePathname();

  useEffect(() => {
    track("app_open", { standalone: isStandalone() });
    // Opened by tapping a notification (public/sw.js marks the address):
    // count it, then take the mark out of the address.
    const params = new URLSearchParams(window.location.search);
    if (params.get("from") === "notification") {
      track("notification_opened", { kind: params.get("kind") ?? "other" });
      params.delete("from");
      params.delete("kind");
      const rest = params.toString();
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${rest ? `?${rest}` : ""}${window.location.hash}`);
    }
    let last: string | null | undefined;
    const sync = () => {
      const id = getAccount()?.id ?? null;
      if (id === last) return;
      // Only reset on a real sign out, not on the first read.
      if (id || last) identify(id);
      last = id;
    };
    void loadTrackingConfig().then(() => {
      startThirdParties();
      sync();
    });
    return subscribeAccount(sync);
  }, []);

  useEffect(() => {
    if (!pathname) return;
    void loadTrackingConfig().then(() => trackPageView(pathname));
  }, [pathname]);

  return null;
}
