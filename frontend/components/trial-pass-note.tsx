"use client";

import Link from "next/link";

import { IconLock } from "@/components/pause-icons";
import { haptic } from "@/lib/haptics";
import { usePauseMarks } from "@/lib/trial";

/**
 * On the trial, for screens whose Pauses are all in the Pass (Moments,
 * Practice): look around freely; playing needs the Pass, and the free Sleep
 * and Calm Pauses are on Home (founder, 16 Dec 2026).
 */
export function TrialPassNote({ what }: { what: string }) {
  const markOf = usePauseMarks();
  if (markOf({ pauseType: "practice" }) !== "locked") return null;
  const sleepFree = markOf({ pauseType: "right-now", outcomeId: "sleep" }) === "free";
  const calmFree = markOf({ pauseType: "right-now", outcomeId: "calm" }) === "free";
  const free = [sleepFree ? "Sleep" : null, calmFree ? "Calm" : null].filter(Boolean).join(" and ");
  return (
    <div className="ds-card flex items-start gap-3 px-4 py-3.5" role="note">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full" style={{ background: "var(--ds-surface-raised)", color: "var(--ds-text-secondary)" }}>
        <IconLock className="h-4 w-4" />
      </span>
      <p className="text-[0.85rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
        Look around {what}: playing these Pauses is part of the{" "}
        <Link href="/profile/pass" onClick={() => haptic("tap")} className="font-semibold" style={{ color: "var(--ds-accent)" }}>
          Pass
        </Link>
        .{free ? ` Your free ${free} Pause${sleepFree && calmFree ? "s are" : " is"} on Home.` : ""}
      </p>
    </div>
  );
}
