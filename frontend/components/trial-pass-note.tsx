"use client";

import Link from "next/link";

import { IconLock } from "@/components/pause-icons";
import { haptic } from "@/lib/haptics";
import { passPriceLine } from "@/lib/offer";
import { usePassOffer } from "@/lib/pass-client";
import { useAppAccess, usePauseMarks } from "@/lib/trial";

/**
 * For screens whose Pauses are closed right now (signed out, or the 2 free
 * Pauses are used): look around freely; playing needs an account or the
 * Pass (founder, 23 Dec 2026).
 */
export function TrialPassNote({ what }: { what: string }) {
  const markOf = usePauseMarks();
  const offer = usePassOffer();
  const signedOut = useAppAccess() === "sign-in";
  if (markOf({ pauseType: "practice" }) !== "locked") return null;
  return (
    <div className="ds-card flex items-start gap-3 px-4 py-3.5" role="note">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full" style={{ background: "var(--ds-surface-raised)", color: "var(--ds-text-secondary)" }}>
        <IconLock className="h-4 w-4" />
      </span>
      {signedOut ? (
        <p className="text-[0.85rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
          Look around {what}.{" "}
          <Link href="/auth?mode=signup" onClick={() => haptic("tap")} className="font-semibold" style={{ color: "var(--ds-accent)" }}>
            Sign up
          </Link>{" "}
          for any 2 Pauses, free. No card needed.
        </p>
      ) : (
        <p className="text-[0.85rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
          Look around {what}: playing these Pauses is part of the{" "}
          <Link href="/profile/pass" onClick={() => haptic("tap")} className="font-semibold" style={{ color: "var(--ds-accent)" }}>
            Pass
          </Link>
          . {passPriceLine(offer)}
        </p>
      )}
    </div>
  );
}
