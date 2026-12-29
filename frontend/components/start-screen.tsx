"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { HarmonyFormVisual } from "@/components/harmony-form-visual";
import { getCard } from "@/lib/content-store";
import { variantByCode } from "@/lib/landing-variants";
import { rememberSource } from "@/lib/install-prompt";
import { getAccount } from "@/lib/account-store";
import { composeCardPause, composeFeelingsPause } from "@/lib/pause-engine";
import { createPauseRecord } from "@/lib/pause-storage";
import { upsertProfile } from "@/lib/mvp-storage";

// /start: the landing page's "Explore the app" (founder, 16 Dec 2026: ad →
// landing → the app). Straight to Home, no Entry screen, keeping where they
// came from (the ad's tags) for sign up later. Anyone can look around; a
// Pause or writing asks for an account, and a new account gets one Sleep
// and one Calm Pause free (lib/trial.ts).
export function StartScreen() {
  const router = useRouter();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    rememberSource(window.location.search);
    upsertProfile({ onboardingCompleted: true });
    const params = new URLSearchParams(window.location.search);
    // The landing page's feeling picker (?feelings=Anxiety,Overthinking): the
    // Pause it showed. Signed out, sign up first, then back here to play it.
    const feelings = (params.get("feelings") ?? "").split(",").map((item) => item.trim()).filter(Boolean);
    const feelingsPause = feelings.length > 0 ? composeFeelingsPause(feelings) : null;
    if (feelingsPause) {
      if (!getAccount()) {
        router.replace(`/auth?mode=signup&redirectTo=${encodeURIComponent(`/start?feelings=${feelings.join(",")}`)}`);
        return;
      }
      const record = createPauseRecord(feelingsPause);
      router.replace(`/pause/player?session=${record.id}`);
      return;
    }
    // The landing page's main button (?pause=calm, the free guest Pause), or
    // back from signing up at a Home Pause (?pause=sleep): that Pause, made fresh.
    const card = getCard(params.get("pause") ?? "");
    if (card) {
      const pause = composeCardPause(card);
      // Signed out, from the landing page: the guest Pause starts at once,
      // without "I'm ready" (one tap, Utkarsh 29 Dec 2026); a phone that
      // won't play sound before a tap on this page shows the play button.
      // An ad's version of the page (?lv=v_a1) plays its own Pause.
      const variant = variantByCode(params.get("lv"));
      const guest = !getAccount() && (card.id === "calm" || variant?.cardId === card.id);
      const record = createPauseRecord(
        guest ? { ...pause, requiresArrive: false, arrivalGuidance: [], guestStart: true, ...(variant ? { landingVariant: variant.code } : {}) } : pause,
      );
      router.replace(`/pause/player?session=${record.id}`);
      return;
    }
    router.replace("/");
  }, [router]);

  return (
    <div className="grid min-h-dvh place-items-center" style={{ background: "#1d1b4c" }}>
      <HarmonyFormVisual playing={false} dark className="ds-breathe w-[min(44vw,12rem)] opacity-70" />
      <p className="sr-only">Opening Inner Pause</p>
    </div>
  );
}
