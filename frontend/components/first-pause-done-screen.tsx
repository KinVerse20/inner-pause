"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { HarmonyFormVisual } from "@/components/harmony-form-visual";
import { IconCheck } from "@/components/pause-icons";
import { InstallGuide } from "@/components/install-guide";
import { track } from "@/lib/analytics";
import { hasActivePass } from "@/lib/entitlements";
import { haptic } from "@/lib/haptics";
import { usePassOffer } from "@/lib/pass-client";
import { rupees } from "@/lib/pass-summary";

const PASS_INCLUDES = ["Every Pause, whenever you need one", "All five Practice paths", "Moments, your journal and Tell, with nothing held back"];

// After the free Pause's check in (pause-player-screen.tsx): first keep
// Inner Pause one tap away (install, for this phone and browser), then the
// Pass to keep going. Never in the way: "Not now" goes Home, and the Pause
// just listened to stays in the journal to read.
export function FirstPauseDoneScreen() {
  const router = useRouter();
  const offer = usePassOffer();

  useEffect(() => {
    // Someone with the Pass has nothing to buy here.
    if (hasActivePass()) {
      router.replace("/");
      return;
    }
    track("first_pause_done_viewed");
  }, [router]);

  return (
    <div
      className="relative flex min-h-dvh flex-col overflow-x-hidden"
      style={{
        background: "radial-gradient(90% 40% at 50% 14%, var(--ds-accent-soft) 0%, var(--ds-bg) 70%)",
        color: "var(--ds-text)",
        fontFamily: "var(--ds-font-sans)",
      }}
    >
      <main className="mx-auto flex w-full max-w-[26rem] flex-1 flex-col px-6 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-[calc(2rem+env(safe-area-inset-top))]">
        <div className="ds-settle grid justify-items-center text-center">
          <HarmonyFormVisual playing={false} className="ds-only-light w-[min(32vw,7.5rem)]" />
          <HarmonyFormVisual playing={false} dark className="ds-only-dark w-[min(32vw,7.5rem)]" />
          <h1 className="mt-5 text-[1.4rem] font-semibold leading-snug tracking-[-0.01em]">Your first Pause is complete</h1>
          <p className="mt-2 text-[0.95rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
            Notice how you feel now. Whenever you need that again, Inner Pause is here.
          </p>
        </div>

        <section className="ds-settle mt-7" style={{ animationDelay: "0.06s" }} aria-labelledby="keep-it-close">
          <h2 id="keep-it-close" className="mb-3 text-[0.8rem] font-semibold uppercase tracking-[0.12em]" style={{ color: "var(--ds-text-muted)" }}>
            Keep it one tap away
          </h2>
          <InstallGuide from="first-pause" />
        </section>

        <section className="ds-settle ds-card mt-6 px-5 py-5" style={{ animationDelay: "0.1s" }} aria-labelledby="keep-going">
          <h2 id="keep-going" className="text-[1.05rem] font-semibold">
            Keep going with the Inner Pause Pass
          </h2>
          <p className="mt-1 text-[1rem]">
            {offer.priceInr < offer.listPriceInr ? (
              <s className="mr-2" style={{ color: "var(--ds-text-muted)" }}>
                {rupees(offer.listPriceInr)}
              </s>
            ) : null}
            <span className="font-semibold">{rupees(offer.priceInr)}</span> for a year
          </p>
          <ul className="mt-3 space-y-2">
            {PASS_INCLUDES.map((item) => (
              <li key={item} className="flex gap-2.5 text-[0.9rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
                <IconCheck className="mt-1 h-4 w-4 shrink-0" style={{ color: "var(--ds-accent)" }} />
                {item}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[0.8rem] leading-5" style={{ color: "var(--ds-text-muted)" }}>
            Paid once for the year. Nothing renews by itself.
          </p>
          <Link
            href="/profile/pass"
            onClick={() => {
              haptic("tap");
              track("pass_offer_clicked", { from: "first-pause" });
            }}
            className="ds-filled ds-tap mt-4 w-full"
          >
            Get the Pass
          </Link>
        </section>

        <Link href="/" className="ds-tap mt-4 grid min-h-11 place-items-center text-[0.9rem] font-semibold" style={{ color: "var(--ds-accent)" }}>
          Not now
        </Link>
      </main>
    </div>
  );
}
