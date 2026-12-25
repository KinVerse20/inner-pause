"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { TRIAL_DAYS } from "@inner-pause/shared";

import { HarmonyFormVisual } from "@/components/harmony-form-visual";
import { CENTRE_HEALING } from "@/lib/centre-healing";
import { chakraMap } from "@/data/chakras";
import { haptic } from "@/lib/haptics";
import { readMvpState, subscribeMvpState } from "@/lib/mvp-storage";
import { formatPassDate, rupees } from "@/lib/pass-summary";
import { knownPassPrice } from "@/lib/pass-price";
import { getPassExpiresAt, getPassState, getTrial } from "@/lib/entitlements";

// The first time someone reaches the app (founder, 9 Dec: "a proper
// introduction... how to use the app and when to use it"): four short
// screens, whichever way they came in (Entry, or an ad through /install).
// Skippable, shown once, and again any time from the Guide.

const SEEN_KEY = "inner-pause:intro-seen";
const SHOW_EVENT = "inner-pause:show-intro";

function introSeen() {
  try {
    return window.localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return true;
  }
}

function markIntroSeen() {
  try {
    window.localStorage.setItem(SEEN_KEY, "1");
  } catch {}
}

/** Opens the tour from anywhere (the Guide's "Show the introduction again"). */
export function showIntroTour() {
  window.dispatchEvent(new Event(SHOW_EVENT));
}

// Not over these: the brand, invite and sign in pages, legal pages, the player (never
// interrupt a Pause), /start (it hands straight on to the free Pause from the
// landing page, and the tour would stay open over the player) and admin.
const QUIET_PATHS = ["/entry", "/invite", "/install", "/welcome", "/start", "/auth", "/local-test-sign-in", "/about", "/offline", "/terms", "/privacy-policy", "/refund-policy", "/pause/player", "/admin"];
const isQuiet = (pathname: string) => QUIET_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));

/** Mounted once in the layout: shows the tour on a first visit, and when asked. */
export function IntroGate() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    const sync = () => setEntered(readMvpState().profile.onboardingCompleted);
    sync();
    return subscribeMvpState(sync);
  }, []);

  useEffect(() => {
    if (!entered || !pathname || isQuiet(pathname) || introSeen()) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOpen(true);
  }, [entered, pathname]);

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(SHOW_EVENT, show);
    return () => window.removeEventListener(SHOW_EVENT, show);
  }, []);

  if (!open) return null;
  return (
    <IntroTour
      onDone={() => {
        markIntroSeen();
        setOpen(false);
      }}
    />
  );
}

const MOMENTS = ["Can't sleep", "Before an interview", "After an argument", "Overthinking", "Feeling low", "Can't focus", "Stressed at work", "Need a fresh start"];
const MOMENT_COLOURS = ["#8d64bd", "#c45b5b", "#4eaa75", "#6665bd", "#d4a128", "#4a8fd1", "#e0884a", "#C4473A"];

// The welcome card's own short words for what each sound is for (the player
// says more, from CENTRE_HEALING).
const WELCOME_SOUNDS = [
  { id: "root", words: "for fear and worry" },
  { id: "heart", words: "for hurt and loneliness" },
  { id: "third-eye", words: "for too many thoughts" },
  { id: "crown", words: "for feeling restless" },
] as const;

interface Step {
  label: string;
  title: string;
  body: ReactNode;
}

function steps(): Step[] {
  const offer = knownPassPrice();
  // Older accounts kept their free days; everyone else gets one free Pause.
  const days = getTrial().kind === "days";
  // Already open (an invite link, or the Pass): no price and no talk of locks.
  const open = getPassState() === "active";
  const until = getPassExpiresAt();
  const onOffer = offer.priceInr < offer.listPriceInr;
  return [
    {
      label: "Welcome",
      title: "Feel calm in a few minutes",
      body: (
        <>
          <p>
            A Pause is a short break with calm sound and slow breathing. The sounds are based on the seven chakras. Each sound is for a
            different feeling.
          </p>
          <ul className="mt-4 space-y-1.5 text-left text-[0.88rem]">
            {WELCOME_SOUNDS.map(({ id, words }) => (
              <li key={id} className="flex items-start gap-2.5">
                <span className="mt-[0.45rem] h-2 w-2 shrink-0 rounded-full" style={{ background: chakraMap[id].color }} aria-hidden="true" />
                <span>
                  <span className="font-semibold" style={{ color: "var(--ds-text)" }}>
                    {CENTRE_HEALING[id].name} {CENTRE_HEALING[id].hz} Hz
                  </span>{" "}
                  {words}
                </span>
              </li>
            ))}
          </ul>
        </>
      ),
    },
    {
      label: "When to use it",
      title: "When you need a break",
      body: (
        <>
          <p>Play a Pause at times like these. A few minutes is enough.</p>
          <ul className="mt-4 flex flex-wrap justify-center gap-2" aria-label="Moments for a Pause">
            {MOMENTS.map((moment, index) => (
              <li key={moment} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[0.85rem] font-medium" style={{ background: "var(--ds-surface)", color: "var(--ds-text)", boxShadow: "inset 0 0 0 1px var(--ds-border)" }}>
                <span className="h-2 w-2 rounded-full" style={{ background: MOMENT_COLOURS[index] }} aria-hidden="true" />
                {moment}
              </li>
            ))}
          </ul>
        </>
      ),
    },
    {
      label: "How to use it",
      title: "Four simple steps",
      body: (
        <ol className="space-y-3 text-left">
          {[
            "Sit in a quiet place. Use headphones if you have them.",
            "Choose how you feel, or write what is on your mind.",
            "Press play. Breathe slowly with the circle.",
            "At the end, tell us how you feel. The app saves it, so you can see what helps you.",
          ].map((text, index) => (
            <li key={text} className="flex gap-3">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-[0.85rem] font-semibold" style={{ background: "var(--ds-accent-soft)", color: "var(--ds-accent)" }} aria-hidden="true">
                {index + 1}
              </span>
              <span className="pt-0.5">{text}</span>
            </li>
          ))}
        </ol>
      ),
    },
    {
      label: open ? "Your access" : days ? "Your free days" : "Your free Pauses",
      title: open ? "Everything is open for you" : days ? `${TRIAL_DAYS} days of everything, free` : "2 Pauses are free",
      body: (
        <>
          <p>
            {open
              ? `You can play every Pause${until ? ` until ${formatPassDate(new Date(until))}` : ""}. Nothing to pay now.`
              : days
                ? `Everything is free for ${TRIAL_DAYS} days. The days start when you play your first Pause.`
                : "Try a 5-minute Calm Pause now. Sign up for 2 more free, any Pauses you like. No payment needed."}
          </p>
          {open ? null : (
            <p className="mt-3">
              To open everything, buy the Pass for{" "}
              {onOffer ? (
                <>
                  <s>{rupees(offer.listPriceInr)}</s>{" "}
                </>
              ) : null}
              <span className="font-semibold" style={{ color: "var(--ds-text)" }}>
                {rupees(offer.priceInr)}
              </span>{" "}
              for 1 year. You pay only once. No automatic payments.
            </p>
          )}
          <p className="ds-caption mt-4" style={{ color: "var(--ds-text-muted)" }}>
            Inner Pause helps you relax. It does not replace a doctor or mental health care.
          </p>
        </>
      ),
    },
  ];
}

export function IntroTour({ onDone }: { onDone: () => void }) {
  const [index, setIndex] = useState(0);
  const panelRef = useRef<HTMLDivElement>(null);
  const all = steps();
  const step = all[index];
  const last = index === all.length - 1;

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onDone();
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      previouslyFocused?.focus();
    };
  }, [onDone]);

  const next = () => {
    haptic("tap");
    if (last) onDone();
    else setIndex((value) => value + 1);
  };

  return createPortal(
    <div
      ref={panelRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="intro-title"
      className="fixed inset-0 z-[60] flex flex-col overflow-y-auto outline-none"
      style={{ background: "radial-gradient(90% 50% at 50% 18%, var(--ds-accent-soft) 0%, var(--ds-bg) 70%)", color: "var(--ds-text)", fontFamily: "var(--ds-font-sans)" }}
    >
      <div className="mx-auto flex min-h-full w-full max-w-[26rem] flex-col px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-[calc(0.75rem+env(safe-area-inset-top))]">
        <div className="flex items-center justify-between">
          {index > 0 ? (
            <button type="button" onClick={() => setIndex((value) => value - 1)} className="ds-tap min-h-11 rounded-full px-2 text-sm font-semibold" style={{ color: "var(--ds-text-secondary)" }}>
              Back
            </button>
          ) : (
            <span />
          )}
          <button type="button" onClick={onDone} className="ds-tap min-h-11 rounded-full px-2 text-sm font-semibold" style={{ color: "var(--ds-accent)" }}>
            {last ? "Close" : "Skip"}
          </button>
        </div>

        <div key={index} className="ds-settle flex flex-1 flex-col items-center justify-center py-4 text-center" aria-live="polite">
          <HarmonyFormVisual playing className="ds-only-light w-[min(34vw,8.5rem,18dvh)]" />
          <HarmonyFormVisual playing dark className="ds-only-dark w-[min(34vw,8.5rem,18dvh)]" />
          <p className="ds-label mt-5 uppercase" style={{ color: "var(--ds-accent)" }}>
            {step.label} · {index + 1} of {all.length}
          </p>
          <h2 id="intro-title" className="ds-display mt-2 text-[1.6rem] leading-tight">
            {step.title}
          </h2>
          <div className="mt-3 w-full text-[0.95rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
            {step.body}
          </div>
        </div>

        <div className="flex justify-center gap-2 pb-4">
          {all.map((item, dotIndex) => (
            <button
              key={item.label}
              type="button"
              aria-label={`${item.label}, ${dotIndex + 1} of ${all.length}`}
              aria-current={dotIndex === index ? "step" : undefined}
              onClick={() => setIndex(dotIndex)}
              className="grid min-h-6 min-w-6 place-items-center"
            >
              <span
                className="block h-2 rounded-full transition-[width,background-color] duration-200"
                style={{ width: dotIndex === index ? "1.75rem" : "0.5rem", background: dotIndex === index ? "var(--ds-accent)" : "var(--ds-border)" }}
                aria-hidden="true"
              />
            </button>
          ))}
        </div>
        <button type="button" onClick={next} className="ds-filled w-full">
          {last ? "Let’s begin" : "Next"}
        </button>
      </div>
    </div>,
    document.body,
  );
}

export { markIntroSeen };
