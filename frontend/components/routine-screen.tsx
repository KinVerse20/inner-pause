"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { HarmonyFormVisual } from "@/components/harmony-form-visual";
import { getAccount } from "@/lib/account-store";
import { createPauseRecord } from "@/lib/pause-storage";
import { composeRoutinePause, type RoutineId } from "@/lib/routines";

// /routine/<id>: a daily routine's notification, or "Play now" on Home.
// The routine's Pause, made fresh, opens at "Start". Signed out, sign in
// first and come back here.
export function RoutineScreen({ routineId }: { routineId: RoutineId }) {
  const router = useRouter();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (!getAccount()) {
      router.replace(`/auth?redirectTo=${encodeURIComponent(`/routine/${routineId}`)}`);
      return;
    }
    const record = createPauseRecord(composeRoutinePause(routineId));
    router.replace(`/pause/player?session=${record.id}`);
  }, [router, routineId]);

  return (
    <div className="grid min-h-dvh place-items-center" style={{ background: "#1d1b4c" }}>
      <HarmonyFormVisual playing={false} dark className="ds-breathe w-[min(44vw,12rem)] opacity-70" />
      <p className="sr-only">Opening your routine</p>
    </div>
  );
}
