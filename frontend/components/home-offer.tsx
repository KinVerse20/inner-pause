"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { getAccount } from "@/lib/account-store";
import { haptic } from "@/lib/haptics";
import { ACCOUNT_OFFER, OFFER_LINE } from "@/lib/offer";
import { DEFAULT_PLAY_FOR, lengthLabel, type PlayFor } from "@/lib/play-for";
import { getPreferences, subscribePreferences } from "@/lib/preferences-store";
import { useAppAccess, usePauseMarks } from "@/lib/trial";

// Home, under the question: the one offer (lib/offer.ts), said the same way
// as everywhere else, with where to go next. Nothing once they have the Pass.
export function HomeOffer() {
  const access = useAppAccess();
  const markOf = usePauseMarks();
  const mark = markOf({ pauseType: "practice" });
  if (access === null || mark === null) return null;
  const signedOut = access === "sign-in";
  const text = signedOut ? OFFER_LINE : mark === "free" ? ACCOUNT_OFFER : "You’ve had your 2 free Pauses. Everything with the Pass at 50% off.";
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

/** How long each Home tile plays: 5 minutes signed out, else the length last chosen (5 minutes at first). */
export function useTileLength(): (cardId: string) => string {
  const [chosen, setChosen] = useState<{ sleep: PlayFor; other: PlayFor; signedOut: boolean }>({ sleep: DEFAULT_PLAY_FOR.sleep, other: DEFAULT_PLAY_FOR.other, signedOut: false });
  useEffect(() => {
    const read = () => {
      const playFor = getPreferences().playFor ?? {};
      setChosen({ sleep: playFor.sleep ?? DEFAULT_PLAY_FOR.sleep, other: playFor.other ?? DEFAULT_PLAY_FOR.other, signedOut: !getAccount() });
    };
    read();
    return subscribePreferences(read);
  }, []);
  return (cardId) => {
    const playFor = chosen.signedOut ? 300 : cardId === "sleep" ? chosen.sleep : chosen.other;
    return playFor === "open" ? "Until you stop" : lengthLabel(playFor);
  };
}
