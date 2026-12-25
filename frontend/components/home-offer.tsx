"use client";

import Link from "next/link";

import { haptic } from "@/lib/haptics";
import { ACCOUNT_OFFER, FREE_USED, OFFER_LINE, passPriceLine } from "@/lib/offer";
import { usePassOffer } from "@/lib/pass-client";
import { useAppAccess, usePauseMarks } from "@/lib/trial";

// Home, under the question: the one offer (lib/offer.ts), said the same way
// as everywhere else, with where to go next. Nothing once they have the Pass.
export function HomeOffer() {
  const access = useAppAccess();
  const offer = usePassOffer();
  const markOf = usePauseMarks();
  const mark = markOf({ pauseType: "practice" });
  if (access === null || mark === null) return null;
  const signedOut = access === "sign-in";
  const text = signedOut ? OFFER_LINE : mark === "free" ? ACCOUNT_OFFER : `${FREE_USED} ${passPriceLine(offer)}`;
  return (
    <p className="mt-2 text-[0.85rem] leading-5" style={{ color: "var(--ds-text-secondary)" }}>
      {text}{" "}
      {mark === "free" && !signedOut ? null : (
        <Link
          href={signedOut ? "/auth?mode=signup" : "/profile/pass"}
          onClick={() => haptic("tap")}
          className="font-semibold underline underline-offset-4"
          style={{ color: "var(--ds-accent)" }}
        >
          {signedOut ? "Sign up" : "See the Pass"}
        </Link>
      )}
    </p>
  );
}
