"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { getConsent, hasThirdParties, loadTrackingConfig, setConsent, subscribeConsent } from "@/lib/analytics";

// Asks once before Meta (ad measurement) or PostHog runs (lib/analytics.ts),
// only when one of them is switched on and the admin requires consent (the
// default). Never during a Pause. Inner Pause's own counting is anonymous
// and stays on our server, so it doesn't wait for this.
export function ConsentBanner() {
  const pathname = usePathname();
  const [show, setShow] = useState(false);

  useEffect(() => {
    let active = true;
    const decide = () =>
      void loadTrackingConfig().then((config) => {
        if (active) setShow(config.consentRequired && hasThirdParties(config) && !getConsent());
      });
    decide();
    const off = subscribeConsent(decide);
    return () => {
      active = false;
      off();
    };
  }, []);

  if (!show || pathname?.startsWith("/pause/player")) return null;

  return (
    <div
      role="dialog"
      aria-label="Measuring our ads"
      className="fixed inset-x-0 top-0 z-[60] px-3 pt-[calc(0.5rem+env(safe-area-inset-top))]"
    >
      <div className="ds-card mx-auto max-w-[30rem] px-4 py-3 shadow-lg" style={{ background: "var(--ds-surface)" }}>
        <p className="text-[0.85rem] leading-5" style={{ color: "var(--ds-text-secondary)" }}>
          Can we check if our Instagram ads work? If you say yes, Meta is told when someone signs up or buys the Pass. It is never told what you do or feel in Inner Pause.{" "}
          <Link href="/privacy-policy" className="underline underline-offset-2">
            Privacy
          </Link>
        </p>
        <div className="mt-2.5 flex gap-2">
          <button type="button" onClick={() => setConsent(true)} className="ds-filled ds-tap min-h-10 flex-1 text-[0.85rem]">
            Allow
          </button>
          <button type="button" onClick={() => setConsent(false)} className="ds-outlined ds-tap min-h-10 flex-1 text-[0.85rem]">
            No thanks
          </button>
        </div>
      </div>
    </div>
  );
}
