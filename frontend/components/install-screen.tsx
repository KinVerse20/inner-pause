"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { HarmonyFormVisual } from "@/components/harmony-form-visual";
import { InstallGuide } from "@/components/install-guide";
import { isStandalone, rememberSource } from "@/lib/install-prompt";
import { upsertProfile } from "@/lib/mvp-storage";
import { usePassOffer } from "@/lib/pass-client";
import { rupees } from "@/lib/pass-summary";
import { track } from "@/lib/analytics";

// /install: a short page for links that should lead with installing. One
// line about Inner Pause, the free Pause and the price, the way straight
// into the first Pause, and how to put it on this phone (install-guide.tsx).

const POINTS = ["Calming music for a few minutes, any time you need it", "Help before, during and after big moments", "Five Practice paths of 14 days each"];

export function InstallScreen() {
  const router = useRouter();
  const offer = usePassOffer();
  const [search, setSearch] = useState("");

  useEffect(() => {
    rememberSource(window.location.search);
    // Opened from the home screen already: straight into the app.
    if (isStandalone()) {
      upsertProfile({ onboardingCompleted: true });
      router.replace("/");
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSearch(window.location.search);
  }, [router]);

  return (
    <div
      className="relative flex min-h-dvh flex-col overflow-x-hidden"
      style={{
        background: "radial-gradient(90% 45% at 50% 22%, var(--ds-accent-soft) 0%, var(--ds-bg) 70%)",
        color: "var(--ds-text)",
        fontFamily: "var(--ds-font-sans)",
      }}
    >
      <main className="mx-auto flex w-full max-w-[26rem] flex-1 flex-col px-6 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-[calc(2.5rem+env(safe-area-inset-top))]">
        <div className="ds-settle grid justify-items-center text-center">
          <HarmonyFormVisual playing className="ds-only-light w-[min(40vw,9.5rem)]" />
          <HarmonyFormVisual playing dark className="ds-only-dark w-[min(40vw,9.5rem)]" />
          <p className="mt-6 text-[1.05rem] font-semibold tracking-[0.34em]">INNER PAUSE</p>
          <h1 className="mt-3 text-[1.45rem] font-semibold leading-snug tracking-[-0.01em]">
            Pause the noise.
            <br />
            Return to you.
          </h1>
        </div>

        <ul className="ds-settle mt-7 space-y-2.5" style={{ animationDelay: "0.06s" }}>
          {POINTS.map((point) => (
            <li key={point} className="flex gap-3 text-[0.95rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
              <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: "var(--ds-accent)" }} aria-hidden="true" />
              {point}
            </li>
          ))}
        </ul>

        <section className="ds-settle ds-card mt-6 px-5 py-4 text-center" style={{ animationDelay: "0.1s" }} aria-label="Price">
          <p className="text-[0.95rem] font-semibold">Try a 5-minute Calm Pause now. Sign up for 2 more free.</p>
          <p className="mt-1 text-[0.9rem]" style={{ color: "var(--ds-text-secondary)" }}>
            Then{" "}
            {offer.priceInr < offer.listPriceInr ? (
              <s className="mr-1" style={{ color: "var(--ds-text-muted)" }}>
                {rupees(offer.listPriceInr)}
              </s>
            ) : null}
            <span className="font-semibold" style={{ color: "var(--ds-text)" }}>
              {rupees(offer.priceInr)}
            </span>{" "}
            a year{offer.priceInr < offer.listPriceInr ? ", launch offer" : ""}
          </p>
        </section>

        <div className="ds-settle mt-auto space-y-3 pt-8" style={{ animationDelay: "0.14s" }}>
          <Link href={`/start${search}`} onClick={() => track("landing_cta", { from: "install" })} className="ds-filled ds-tap w-full text-center">
            Explore the app
          </Link>
          <p className="pt-2 text-center text-[0.8rem] font-semibold uppercase tracking-[0.12em]" style={{ color: "var(--ds-text-muted)" }}>
            Or put it on your home screen
          </p>
          <InstallGuide from="install" path={`/start${search}`} />
          <p className="text-center text-[0.75rem]" style={{ color: "var(--ds-text-muted)" }}>
            <Link href="/terms" className="underline underline-offset-2">
              Terms
            </Link>{" "}
            ·{" "}
            <Link href="/privacy-policy" className="underline underline-offset-2">
              Privacy
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
