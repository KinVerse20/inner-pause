"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { HarmonyFormVisual } from "@/components/harmony-form-visual";
import { getCard } from "@/lib/content-store";
import { rememberSource } from "@/lib/install-prompt";
import { composeCardPause } from "@/lib/pause-engine";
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
    // Back from signing up at a Home Pause (?pause=sleep): that Pause, made fresh.
    const card = getCard(new URLSearchParams(window.location.search).get("pause") ?? "");
    if (card) {
      const record = createPauseRecord(composeCardPause(card));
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
