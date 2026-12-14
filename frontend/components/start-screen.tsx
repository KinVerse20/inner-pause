"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

import { HarmonyFormVisual } from "@/components/harmony-form-visual";
import { markIntroSeen } from "@/components/intro-tour";
import { getAccount } from "@/lib/account-store";
import { rememberSource } from "@/lib/install-prompt";
import { upsertProfile } from "@/lib/mvp-storage";
import { composeAllCentresPause, composeFeelingsPause } from "@/lib/pause-engine";
import { createPauseRecord } from "@/lib/pause-storage";
import { pauseAccess } from "@/lib/trial";

// /start: the landing page's "Experience your first Pause" (ad → landing →
// sign up → Pause). Nothing in between: no install, no introduction, no
// Entry screen. Signed out, it goes to sign up and comes back here; signed
// in, it makes the Pause (the feelings picked on the landing page, or the
// Pause for all seven centres) and opens the player, where it's the free
// one. With the free Pause already used, it goes to the Pass.
export function StartScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    rememberSource(window.location.search);
    const feelings = (params.get("feelings") ?? "")
      .split(",")
      .map((feeling) => feeling.trim())
      .filter(Boolean)
      .slice(0, 8);
    const here = `/start${feelings.length ? `?feelings=${encodeURIComponent(feelings.join(","))}` : ""}`;

    if (!getAccount()) {
      router.replace(`/auth?mode=signup&redirectTo=${encodeURIComponent(here)}`);
      return;
    }
    // Straight to the Pause: the Entry screen and the introduction are for
    // people who open the app on their own, not for someone who just chose.
    upsertProfile({ onboardingCompleted: true });
    markIntroSeen();
    if (pauseAccess() === "pass") {
      router.replace("/profile/pass");
      return;
    }
    const definition = (feelings.length ? composeFeelingsPause(feelings) : null) ?? composeAllCentresPause();
    const record = createPauseRecord(definition);
    router.replace(`/pause/player?session=${record.id}&from=start`);
  }, [params, router]);

  return (
    <div className="grid min-h-dvh place-items-center" style={{ background: "#1d1b4c" }}>
      <HarmonyFormVisual playing={false} dark className="ds-breathe w-[min(44vw,12rem)] opacity-70" />
      <p className="sr-only">Preparing your first Pause</p>
    </div>
  );
}
