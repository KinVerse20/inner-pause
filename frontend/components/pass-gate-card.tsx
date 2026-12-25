"use client";

import Link from "next/link";
import { TRIAL_DAYS } from "@inner-pause/shared";

import { haptic } from "@/lib/haptics";
import { rupees } from "@/lib/pass-summary";
import { usePassOffer } from "@/lib/pass-client";
import type { PauseAccess } from "@/lib/trial";
import { getTrial } from "@/lib/entitlements";
import { FREE_USED, PASS_PROMISE } from "@/lib/offer";

// The light version of the player's trial gate (pause-player-screen.tsx
// TrialGate), for screens outside a Pause: sign in for the trial, or, with
// the trial used, the Pass. One clear way on; the screen around it stays.
export function PassGateCard({
  need,
  redirectTo,
  what,
  onClose,
}: {
  need: Exclude<PauseAccess, "ok">;
  /** Where sign in comes back to. */
  redirectTo: string;
  /** What the person tried to do, for the sign in line: "write in your journal". */
  what: string;
  onClose?: () => void;
}) {
  const offer = usePassOffer();
  return (
    <section aria-label={need === "sign-in" ? "Sign in to begin" : "The Inner Pause Pass"} className="ds-card ds-settle px-5 py-5 text-center">
      {need === "sign-in" ? (
        <>
          <h2 className="ds-h3">Create an account to begin</h2>
          <p className="mt-1.5 text-sm leading-6" style={{ color: "var(--ds-text-secondary)" }}>
            Create an account to {what}. Everything you save stays with it, and any 2 Pauses are free.
          </p>
          <Link
            href={`/auth?mode=signup&redirectTo=${encodeURIComponent(redirectTo)}`}
            onClick={() => haptic("tap")}
            className="ds-filled ds-tap mt-4 inline-flex justify-center px-8"
          >
            Create account
          </Link>
        </>
      ) : (
        <>
          <h2 className="ds-h3">Want to continue?</h2>
          <p className="mt-1.5 text-sm leading-6" style={{ color: "var(--ds-text-secondary)" }}>
            {getTrial().kind === "days" ? `Your ${TRIAL_DAYS} free days are over.` : FREE_USED} The Inner Pause Pass opens everything for one year. You can always read what you saved.
          </p>
          <p className="mt-3 text-base">
            {offer.priceInr < offer.listPriceInr ? (
              <s className="mr-2" style={{ color: "var(--ds-text-muted)" }}>
                {rupees(offer.listPriceInr)}
              </s>
            ) : null}
            <span className="font-semibold">{rupees(offer.priceInr)}</span> a year
          </p>
          <p className="mt-1 text-[0.8rem] leading-5" style={{ color: "var(--ds-text-muted)" }}>
            {PASS_PROMISE}
          </p>
          <Link href="/profile/pass" onClick={() => haptic("tap")} className="ds-filled ds-tap mt-4 inline-flex justify-center px-8">
            See the Pass
          </Link>
        </>
      )}
      {onClose ? (
        <button
          type="button"
          onClick={onClose}
          className="ds-tap mt-2 block min-h-11 w-full text-sm font-medium underline underline-offset-4"
          style={{ color: "var(--ds-text-secondary)" }}
        >
          Not now
        </button>
      ) : null}
    </section>
  );
}
