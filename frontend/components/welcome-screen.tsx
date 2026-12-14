"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { MAX_TELL_EMOTIONS, planFeelingStops } from "@inner-pause/shared";

import { HarmonyFormVisual } from "@/components/harmony-form-visual";
import { IconCheck, IconChevronDown, IconFeather, IconMic, IconSliders } from "@/components/pause-icons";
import { NavMomentsIcon, NavPracticeIcon, NavYouIcon } from "@/components/nav-icons";
import { Reveal } from "@/components/reveal";
import { BREATH_IN_SECONDS, BREATH_OUT_SECONDS, breathCountAt } from "@/lib/breath-count";
import { CHAKRA_GUIDE } from "@/lib/chakra-guide";
import { haptic } from "@/lib/haptics";
import { rememberSource } from "@/lib/install-prompt";
import { rupees } from "@/lib/pass-summary";
import { usePassOffer } from "@/lib/pass-client";
import { track } from "@/lib/analytics";
import { CENTRE_HEALING } from "@/lib/centre-healing";

// /welcome: where the Instagram ads land. What Inner Pause is, how a Pause
// works (real screens from the app), one breath with us, the Pause the app
// would make for how they feel (the app's own planner, so it's true), the
// seven centres, the price (from the server), and honest answers. Every
// button goes to /start, keeping the ad's utm_ tags and click id: sign up,
// then straight into the first Pause, free, nothing to install first.

const FEELINGS = ["Anxiety", "Overthinking", "Overwhelm", "Sadness", "Anger", "Loneliness", "Self-doubt", "Lack of purpose"];
const PAUSE_SECONDS = 10 * 60;
const DEMO_BREATHS = 3;

const CENTRE = Object.fromEntries(CHAKRA_GUIDE.map((centre) => [centre.id, centre]));

const HELPS = [
  { title: "Calm in minutes", body: "Sound and slow breathing settle your body before your mind has to catch up." },
  { title: "Ready for big moments", body: "A Pause for before an interview, during a hard talk or after a long day." },
  { title: "A habit that holds", body: "Fourteen small days at a time, with one task to carry into each one." },
  { title: "Your own story", body: "What you felt and what helped, kept privately so you can see how far you've come." },
];

const FEATURES: Array<{ title: string; body: string; icon: ReactNode }> = [
  { title: "All centres Pause", body: "One tap: all seven centres, root to crown, a minute each.", icon: <PauseGlyph /> },
  { title: "Tell it", body: "Write or say what's on your mind, in English or Hindi.", icon: <IconMic className="h-5 w-5" /> },
  { title: "Moments", body: "Before, during and after the moments that matter.", icon: <NavMomentsIcon active={false} className="h-5 w-5" /> },
  { title: "Practice paths", body: "Confidence, calm, focus, sleep and more, 14 days each.", icon: <NavPracticeIcon active={false} className="h-5 w-5" /> },
  { title: "Your sound", body: "Rain, ocean, deep ambient or binaural, tuned to your Pause.", icon: <IconSliders className="h-5 w-5" /> },
  { title: "Journey", body: "A private journal and the story of your Pauses.", icon: <NavYouIcon active={false} className="h-5 w-5" /> },
];

const FAQ = [
  { q: "Is this meditation?", a: "It's gentler than that. A Pause guides your breath with sound for a few minutes. Nothing to get right, and no experience needed." },
  { q: "Do I need headphones?", a: "Not for most sounds. Binaural and Mindspace need them, and everything sounds richer with them." },
  { q: "What do the frequencies do?", a: "Each Pause is tuned to a frequency traditionally linked with one of seven energy centres. While it plays, the app shows what that frequency works on, such as fear at Root 396 Hz or overthinking at Third Eye 852 Hz, and how it helps. The research is still young, so we offer it as something gentle to try, not a promise." },
  { q: "When should I use it?", a: "Whenever the day gets loud: when you can't sleep, before an interview, after an argument, when your thoughts won't stop or you need a fresh start. A few minutes is enough." },
  { q: "What do I get free?", a: "One complete Pause when you create an account: the whole experience, sound, breath and check in. No card or payment details needed." },
  { q: "Do I need to download an app?", a: "No. Inner Pause works in your phone's browser, straight from this page. If you like it, you can add it to your home screen in two taps, like an app." },
  { q: "How does paying work?", a: "After your free Pause, the Inner Pause Pass opens every Pause for a year, paid once by UPI, card or netbanking. It never renews by itself, so there's nothing to cancel." },
  { q: "Is it a replacement for therapy?", a: "No. Inner Pause supports everyday wellbeing. It isn't medical or mental health care." },
];

export function WelcomeScreen() {
  const [search, setSearch] = useState("");
  const offer = usePassOffer();
  const heroRef = useRef<HTMLElement>(null);
  const [pastHero, setPastHero] = useState(false);

  useEffect(() => {
    rememberSource(window.location.search);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSearch(window.location.search);
  }, []);

  // The bottom button shows once the hero's own button has scrolled away.
  useEffect(() => {
    const hero = heroRef.current;
    if (!hero || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setPastHero(!entry.isIntersecting), { threshold: 0.05 });
    observer.observe(hero);
    return () => observer.disconnect();
  }, []);

  // Read half the page: counted once as engaged.
  useEffect(() => {
    let counted = false;
    const onScroll = () => {
      if (counted) return;
      const scrolled = (window.scrollY + window.innerHeight) / document.documentElement.scrollHeight;
      if (scrolled >= 0.5) {
        counted = true;
        engaged("scroll");
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const startHref = `/start${search}`;

  return (
    <div className="min-h-dvh overflow-x-hidden" style={{ background: "var(--ds-bg)", color: "var(--ds-text)", fontFamily: "var(--ds-font-sans)" }}>
      <Hero startHref={startHref} offer={offer} heroRef={heroRef} />

      <main className="mx-auto w-full max-w-[34rem] space-y-20 px-4 pb-28 pt-14 sm:px-6 md:max-w-[44rem]">
        <Reveal>
          <WhatItIs />
        </Reveal>

        <Reveal>
          <HowItWorks />
        </Reveal>

        <Reveal>
          <BreathDemo />
        </Reveal>

        <Reveal>
          <FeelingPicker startHref={startHref} />
        </Reveal>

        <Reveal>
          <Section eyebrow="How it helps" title="Small Pauses, real difference">
            <ul className="grid gap-3 sm:grid-cols-2">
              {HELPS.map((item, index) => (
                <li key={item.title} className="ds-card relative overflow-hidden px-5 py-5">
                  <span className="ds-num absolute right-4 top-3 text-[2.2rem] font-semibold leading-none" style={{ color: "var(--ds-accent-soft)" }} aria-hidden="true">
                    {index + 1}
                  </span>
                  <span className="flex items-center gap-2">
                    <IconFeather className="h-4 w-4 shrink-0" style={{ color: "var(--ds-accent)" }} />
                    <span className="ds-h3">{item.title}</span>
                  </span>
                  <p className="mt-1.5 text-[0.92rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
                    {item.body}
                  </p>
                </li>
              ))}
            </ul>
          </Section>
        </Reveal>

        <Reveal>
          <Section eyebrow="Inside the app" title="Everything you need, nothing you don't">
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {FEATURES.map((feature) => (
                <li key={feature.title} className="ds-card px-4 py-4">
                  <span className="grid h-10 w-10 place-items-center rounded-full" style={{ background: "var(--ds-accent-soft)", color: "var(--ds-accent)" }} aria-hidden="true">
                    {feature.icon}
                  </span>
                  <p className="ds-h3 mt-3">{feature.title}</p>
                  <p className="mt-1 text-[0.85rem] leading-5" style={{ color: "var(--ds-text-secondary)" }}>
                    {feature.body}
                  </p>
                </li>
              ))}
            </ul>
          </Section>
        </Reveal>

        <Reveal>
          <CentresBand />
        </Reveal>

        <Reveal>
          <Pricing startHref={startHref} offer={offer} />
        </Reveal>

        <Reveal>
          <Section eyebrow="Questions" title="Good to know">
            <div className="ds-card divide-y divide-[color:var(--ds-border)]">
              {FAQ.map((item) => (
                <FaqItem key={item.q} question={item.q} answer={item.a} />
              ))}
            </div>
          </Section>
        </Reveal>
      </main>

      <FinalCall startHref={startHref} />

      <StickyCta href={startHref} show={pastHero} />

      <footer className="flex flex-wrap justify-center gap-x-5 gap-y-1 px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-6 text-[0.82rem]" style={{ color: "var(--ds-text-muted)" }}>
        <Link href="/terms" className="ds-tap inline-flex min-h-11 items-center underline underline-offset-4">Terms</Link>
        <Link href="/privacy-policy" className="ds-tap inline-flex min-h-11 items-center underline underline-offset-4">Privacy</Link>
        <Link href="/refund-policy" className="ds-tap inline-flex min-h-11 items-center underline underline-offset-4">Refunds</Link>
      </footer>
    </div>
  );
}

type Offer = ReturnType<typeof usePassOffer>;

function engaged(from: string) {
  track("landing_engaged", { from });
}

function ctaClick(from: string) {
  haptic("tap");
  track("landing_cta", { from });
}

const PRIMARY_CTA = "Experience Your First Pause – Free";

function Hero({ startHref, offer, heroRef }: { startHref: string; offer: Offer; heroRef: React.RefObject<HTMLElement | null> }) {
  return (
    <header
      ref={heroRef}
      className="relative overflow-hidden px-4 pb-14 pt-[calc(2.5rem+env(safe-area-inset-top))] text-center"
      style={{ background: "radial-gradient(120% 70% at 50% 0%, #3b3590 0%, #262357 45%, #1a1840 100%)", color: "var(--ds-on-navy)" }}
    >
      {/* Soft lights drifting behind the rings. */}
      <span className="welcome-orb welcome-orb--a" aria-hidden="true" />
      <span className="welcome-orb welcome-orb--b" aria-hidden="true" />
      <div className="relative mx-auto max-w-[30rem]">
        <p className="text-[0.78rem] font-semibold uppercase tracking-[0.34em]" style={{ color: "#C4B5FD" }}>
          Inner Pause
        </p>
        <div className="mx-auto mt-7 grid w-[min(62vw,15rem)] place-items-center">
          <div className="welcome-breathe">
            <HarmonyFormVisual playing dark className="w-full" />
          </div>
        </div>
        <h1 className="mt-8 text-[2.15rem] font-semibold leading-[1.1] tracking-[-0.02em] sm:text-[2.6rem]">
          Pause the noise.
          <br />
          Return to you.
        </h1>
        <p className="mx-auto mt-4 max-w-[24rem] text-[1.02rem] leading-7" style={{ color: "var(--ds-on-navy-muted)" }}>
          Short guided Pauses of sound and breath that steady you in about three minutes, whenever the day gets loud.
        </p>
        <div className="mt-8 grid justify-items-center gap-3">
          <Link
            href={startHref}
            onClick={() => ctaClick("hero")}
            className="ds-tap inline-flex min-h-[3.25rem] items-center justify-center rounded-full px-7 text-[1rem] font-semibold"
            style={{ background: "#C4B5FD", color: "#1D1B4C", boxShadow: "0 12px 32px rgba(196,181,253,0.28)" }}
          >
            {PRIMARY_CTA}
          </Link>
          <a
            href="#what"
            onClick={() => track("explore_clicked")}
            className="ds-tap inline-flex min-h-11 items-center gap-1 text-[0.92rem] font-medium"
            style={{ color: "var(--ds-on-navy-muted)" }}
          >
            Explore Inner Pause
            <IconChevronDown className="h-4 w-4" />
          </a>
        </div>
        <p className="mt-6 text-[0.8rem]" style={{ color: "var(--ds-on-navy-muted)" }}>
          One full Pause free when you sign up · no card · nothing to install
          <br />
          Then {offer.priceInr < offer.listPriceInr ? <s>{rupees(offer.listPriceInr)}</s> : null}{" "}
          <span className="font-semibold" style={{ color: "var(--ds-on-navy)" }}>
            {rupees(offer.priceInr)}
          </span>{" "}
          a year · never renews by itself
        </p>
      </div>
    </header>
  );
}

// One breath with us, right here: 4 in, 6 out, three times.
function BreathDemo() {
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (startedAt === null) return;
    const timer = window.setInterval(() => setNow(Date.now()), 150);
    return () => window.clearInterval(timer);
  }, [startedAt]);

  const total = DEMO_BREATHS * (BREATH_IN_SECONDS + BREATH_OUT_SECONDS);
  const elapsed = startedAt === null ? 0 : Math.max(0, (now - startedAt) / 1000);
  const running = startedAt !== null && elapsed < total;
  const done = startedAt !== null && elapsed >= total;
  const count = running ? breathCountAt(elapsed) : null;

  const start = () => {
    haptic("moment");
    engaged("breath");
    const at = Date.now();
    setStartedAt(at);
    setNow(at);
  };

  return (
    <section id="breathe" aria-labelledby="breathe-title" className="scroll-mt-6 text-center">
      <p className="ds-label uppercase" style={{ color: "var(--ds-accent)" }}>
        Try it now
      </p>
      <h2 id="breathe-title" className="ds-display mt-2 text-[1.75rem] leading-tight">
        Take three breaths with us
      </h2>
      <p className="mx-auto mt-2 max-w-[22rem] text-[0.95rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
        In for four, out for six. The same rhythm the app uses when you want to count.
      </p>

      <div className="relative mx-auto mt-8 grid h-[15rem] w-[15rem] place-items-center">
        <span
          className="welcome-breath-ring absolute inset-0 rounded-full"
          style={{
            transform: `scale(${count?.phase === "in" ? 1 : count ? 0.62 : 0.8})`,
            transitionDuration: `${count?.phase === "in" ? BREATH_IN_SECONDS : count ? BREATH_OUT_SECONDS : 1.2}s`,
          }}
          aria-hidden="true"
        />
        <span className="absolute inset-[22%] rounded-full" style={{ background: "var(--ds-surface)", boxShadow: "var(--ds-elevation-1)" }} aria-hidden="true" />
        <div className="relative grid justify-items-center" aria-live="polite">
          {count ? (
            <>
              <span className="text-[1.05rem] font-semibold">{count.phase === "in" ? "Breathe in" : "Breathe out"}</span>
              <span className="ds-num text-[2.6rem] font-semibold leading-tight" style={{ color: "var(--ds-accent)" }}>
                {count.count}
              </span>
              <span className="ds-caption">Breath {count.breath} of {DEMO_BREATHS}</span>
            </>
          ) : done ? (
            <span className="max-w-[9rem] text-[0.98rem] font-semibold leading-6">That&rsquo;s a Pause, in miniature.</span>
          ) : (
            <button type="button" onClick={start} className="ds-tap grid min-h-[4.5rem] min-w-[7rem] place-items-center rounded-full text-[1.05rem] font-semibold" style={{ color: "var(--ds-accent)" }}>
              <span className="grid justify-items-center gap-0.5">
                Begin
                <span className="text-[0.76rem] font-medium" style={{ color: "var(--ds-text-muted)" }}>30 seconds</span>
              </span>
            </button>
          )}
        </div>
      </div>

      {done ? (
        <p className="ds-settle mx-auto mt-6 max-w-[22rem] text-[0.95rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
          A full Pause adds sound tuned to how you feel, and a few gentle words.{" "}
          <button type="button" onClick={start} className="ds-tap font-semibold underline underline-offset-4" style={{ color: "var(--ds-accent)" }}>
            Again
          </button>
        </p>
      ) : null}
    </section>
  );
}

// Pick how you feel and see the Pause the app would make: the same planner
// the app uses (planFeelingStops), so what's shown here is what plays there.
function FeelingPicker({ startHref }: { startHref: string }) {
  const [picked, setPicked] = useState<string[]>(["Overthinking"]);
  const stops = useMemo(() => planFeelingStops(picked, PAUSE_SECONDS), [picked]);

  const toggle = (feeling: string) => {
    haptic("tap");
    engaged("feelings");
    setPicked((current) =>
      current.includes(feeling) ? current.filter((item) => item !== feeling) : current.length >= MAX_TELL_EMOTIONS ? current : [...current, feeling],
    );
  };

  return (
    <Section eyebrow="Made for how you feel" title="How are you, right now?">
      <p className="-mt-1 text-[0.95rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
        Choose up to {MAX_TELL_EMOTIONS}. Inner Pause shapes a Pause around them.
      </p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Feelings">
        {FEELINGS.map((feeling) => {
          const on = picked.includes(feeling);
          return (
            <button
              key={feeling}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(feeling)}
              className="ds-tap inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-[0.9rem] font-medium transition-colors"
              style={on ? { background: "var(--ds-accent)", color: "var(--ds-accent-on)" } : { background: "var(--ds-surface)", color: "var(--ds-text)", boxShadow: "inset 0 0 0 1px var(--ds-border)" }}
            >
              {on ? <IconCheck className="h-3.5 w-3.5" /> : null}
              {feeling}
            </button>
          );
        })}
      </div>

      <div className="ds-card mt-1 overflow-hidden" aria-live="polite">
        {stops.length === 0 ? (
          <p className="px-5 py-6 text-center text-[0.92rem]" style={{ color: "var(--ds-text-secondary)" }}>
            Pick a feeling to see your Pause.
          </p>
        ) : (
          <>
            <div className="flex items-baseline justify-between px-5 pt-5">
              <p className="ds-h3">Your Pause</p>
              <p className="ds-num text-[0.85rem]" style={{ color: "var(--ds-text-muted)" }}>
                {PAUSE_SECONDS / 60} min
              </p>
            </div>
            <ol className="space-y-3 px-5 pb-5 pt-3">
              {stops.map((stop) => {
                const centre = CENTRE[stop.chakraId];
                return (
                  <li key={stop.chakraId} className="ds-settle flex gap-3.5">
                    <span
                      className="mt-1 h-3.5 w-3.5 shrink-0 rounded-full"
                      style={{ background: centre?.color, boxShadow: `0 0 14px 3px color-mix(in srgb, ${centre?.color} 45%, transparent)` }}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                        <span className="font-semibold">
                          {centre?.name} <span className="ds-num font-normal" style={{ color: "var(--ds-text-muted)" }}>{stop.hz} Hz</span>
                        </span>
                        <span className="ds-num text-[0.8rem]" style={{ color: "var(--ds-text-muted)" }}>
                          {minutes(stop.seconds)}
                        </span>
                      </span>
                      <span className="block text-[0.86rem] leading-5" style={{ color: "var(--ds-text-secondary)" }}>
                        For {stop.feelings.join(" and ").toLowerCase()} · {centre?.theme.toLowerCase()}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ol>
            <Link href={withFeelings(startHref, picked)} onClick={() => ctaClick("feelings")} className="ds-tap flex min-h-12 items-center justify-center gap-1.5 border-t text-[0.95rem] font-semibold" style={{ borderColor: "var(--ds-border)", color: "var(--ds-accent)" }}>
              Play this Pause free
            </Link>
          </>
        )}
      </div>
    </Section>
  );
}

// The seven centres as one band of colour: tap one to read about it.
function CentresBand() {
  const centres = [...CHAKRA_GUIDE].reverse();
  const [active, setActive] = useState(centres[3].id);
  const current = centres.find((centre) => centre.id === active) ?? centres[0];

  return (
    <Section eyebrow="The sound" title="Seven centres, seven frequencies">
      <p className="-mt-1 text-[0.95rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
        Every Pause is tuned to the frequency traditionally linked with one energy centre. The app shows what each one works on and how it helps, while it plays.
      </p>
      <div
        className="relative mt-2 rounded-full p-1.5"
        style={{ background: `linear-gradient(90deg, ${centres.map((centre) => centre.color).join(", ")})` }}
        role="group"
        aria-label="The seven energy centres"
      >
        <div className="grid grid-cols-7">
          {centres.map((centre) => {
            const on = centre.id === active;
            return (
              <button
                key={centre.id}
                type="button"
                aria-pressed={on}
                aria-label={`${centre.name}, ${centre.frequencyHz} Hz`}
                onClick={() => {
                  haptic("tap");
                  setActive(centre.id);
                }}
                className="ds-tap grid min-h-11 place-items-center rounded-full"
              >
                <span
                  className="block rounded-full transition-all duration-300"
                  style={{ width: on ? 22 : 10, height: on ? 22 : 10, background: on ? "#fff" : "rgba(255,255,255,0.7)", boxShadow: on ? "0 2px 10px rgba(0,0,0,0.25)" : undefined }}
                />
              </button>
            );
          })}
        </div>
      </div>
      <div key={current.id} className="ds-card ds-settle px-5 py-4">
        <p className="flex items-baseline justify-between gap-2">
          <span className="ds-h3 inline-flex items-center gap-2">
            <span className="h-3 w-3 rounded-full" style={{ background: current.color, boxShadow: `0 0 10px 2px color-mix(in srgb, ${current.color} 45%, transparent)` }} aria-hidden="true" />
            {current.name}
          </span>
          <span className="ds-num text-[0.95rem] font-semibold">{current.frequencyHz} Hz</span>
        </p>
        <p className="mt-0.5 text-[0.92rem] font-medium">{current.theme}</p>
        <p className="mt-1.5 text-[0.88rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
          <span className="font-semibold" style={{ color: "var(--ds-text)" }}>
            Works on:
          </span>{" "}
          {CENTRE_HEALING[current.id].healing}. {CENTRE_HEALING[current.id].helps}
        </p>
      </div>
    </Section>
  );
}

function Pricing({ startHref, offer }: { startHref: string; offer: Offer }) {
  const onOffer = offer.priceInr < offer.listPriceInr;
  const off = onOffer ? Math.round((1 - offer.priceInr / offer.listPriceInr) * 100) : 0;
  const includes = ["Every Pause, any time", "All five Practice paths", "Every sound and frequency", "Your journal and story, private"];
  return (
    <Section eyebrow="Simple pricing" title="Your first Pause is free">
      <p className="-mt-1 text-[0.95rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
        Create an account and your first Pause is on us, start to finish, no card needed. Then, if it helps, the Pass:
      </p>
      <div className="relative overflow-hidden rounded-[var(--ds-radius-lg)] px-6 py-7" style={{ background: "linear-gradient(160deg, #2b2766 0%, #1d1b4c 100%)", color: "var(--ds-on-navy)" }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[0.85rem] font-semibold uppercase tracking-[0.12em]" style={{ color: "#C4B5FD" }}>
            Inner Pause Pass
          </p>
          {onOffer ? (
            <span className="rounded-full px-3 py-1 text-[0.72rem] font-semibold uppercase tracking-wide" style={{ background: "#E0A868", color: "#1D1B4C" }}>
              Launch offer · {off}% off
            </span>
          ) : null}
        </div>
        <p className="mt-4 flex items-baseline gap-2.5">
          {onOffer ? (
            <s className="text-[1.1rem]" style={{ color: "var(--ds-on-navy-muted)" }}>
              {rupees(offer.listPriceInr)}
            </s>
          ) : null}
          <span className="ds-num text-[2.6rem] font-semibold leading-none">{rupees(offer.priceInr)}</span>
          <span style={{ color: "var(--ds-on-navy-muted)" }}>a year</span>
        </p>
        <p className="mt-1 text-[0.88rem]" style={{ color: "var(--ds-on-navy-muted)" }}>
          About {rupees(Math.round(offer.priceInr / 12))} a month. Paid once, never renews by itself.
        </p>
        <ul className="mt-5 space-y-2">
          {includes.map((item) => (
            <li key={item} className="flex items-center gap-2.5 text-[0.95rem]">
              <IconCheck className="h-4 w-4 shrink-0" style={{ color: "#C4B5FD" }} />
              {item}
            </li>
          ))}
        </ul>
        <Link
          href={startHref}
          onClick={() => ctaClick("pricing")}
          className="ds-tap mt-7 flex min-h-[3.25rem] items-center justify-center rounded-full px-4 text-center text-[1rem] font-semibold"
          style={{ background: "#C4B5FD", color: "#1D1B4C" }}
        >
          {PRIMARY_CTA}
        </Link>
      </div>
    </Section>
  );
}

function FinalCall({ startHref }: { startHref: string }) {
  return (
    <section className="relative overflow-hidden px-4 py-16 text-center" style={{ background: "radial-gradient(90% 80% at 50% 100%, #3b3590 0%, #1d1b4c 70%)", color: "var(--ds-on-navy)" }}>
      <span className="welcome-orb welcome-orb--b" aria-hidden="true" />
      <div className="relative mx-auto max-w-[26rem]">
        <h2 className="text-[1.8rem] font-semibold leading-tight tracking-[-0.01em]">Your next three minutes could feel different.</h2>
        <p className="mt-3 text-[0.98rem] leading-7" style={{ color: "var(--ds-on-navy-muted)" }}>
          No app to download. Create an account and your first Pause is on us.
        </p>
        <Link
          href={startHref}
          onClick={() => ctaClick("final")}
          className="ds-tap mt-7 inline-flex min-h-[3.25rem] items-center justify-center rounded-full px-7 text-[1rem] font-semibold"
          style={{ background: "#C4B5FD", color: "#1D1B4C" }}
        >
          {PRIMARY_CTA}
        </Link>
        <p className="mt-6 text-[0.78rem] leading-5" style={{ color: "var(--ds-on-navy-muted)" }}>
          Inner Pause supports everyday wellbeing. It is not a substitute for medical or mental health care.
        </p>
      </div>
    </section>
  );
}

function Section({ eyebrow, title, children }: { eyebrow: string; title: string; children: ReactNode }) {
  const id = `welcome-${title.toLowerCase().replace(/[^a-z]+/g, "-")}`;
  return (
    <section aria-labelledby={id} className="space-y-4">
      <div>
        <p className="ds-label uppercase" style={{ color: "var(--ds-accent)" }}>
          {eyebrow}
        </p>
        <h2 id={id} className="ds-display mt-2 text-[1.75rem] leading-tight">
          {title}
        </h2>
      </div>
      {children}
    </section>
  );
}

function FaqItem({ question, answer }: { question: string; answer: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="px-5">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="ds-tap flex min-h-14 w-full items-center justify-between gap-3 text-left text-[0.98rem] font-semibold"
      >
        {question}
        <IconChevronDown className="h-4 w-4 shrink-0 transition-transform duration-300" style={{ transform: open ? "rotate(180deg)" : undefined, color: "var(--ds-text-muted)" }} />
      </button>
      <div className="grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none" style={{ gridTemplateRows: open ? "1fr" : "0fr" }}>
        <div className="overflow-hidden">
          <p className="pb-4 text-[0.92rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
            {answer}
          </p>
        </div>
      </div>
    </div>
  );
}

/** "3 min", "2½ min": a stop's share of the Pause, so the parts add up. */
function minutes(seconds: number) {
  const value = seconds / 60;
  if (Number.isInteger(value)) return `${value} min`;
  const whole = Math.floor(value);
  return Math.abs(value - whole - 0.5) < 0.01 ? `${whole || ""}½ min` : `${Math.round(value)} min`;
}

function PauseGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true">
      <rect x="7" y="5.5" width="3.4" height="13" rx="1.7" />
      <rect x="13.6" y="5.5" width="3.4" height="13" rx="1.7" />
    </svg>
  );
}

/** The landing page's start link with the feelings picked: /start makes that Pause after sign up. */
function withFeelings(href: string, feelings: string[]) {
  const url = new URL(href, "https://theinnerpause.com");
  if (feelings.length) url.searchParams.set("feelings", feelings.join(","));
  return `${url.pathname}${url.search}`;
}

// What it is, plainly: no promises it can't keep.
function WhatItIs() {
  return (
    <section id="what" aria-labelledby="what-title" className="scroll-mt-6 space-y-4">
      <p className="text-[0.8rem] font-semibold uppercase tracking-[0.14em]" style={{ color: "var(--ds-accent)" }}>
        What Inner Pause is
      </p>
      <h2 id="what-title" className="ds-display text-[1.75rem] leading-tight">
        A few quiet minutes, whenever the day gets loud
      </h2>
      <p className="text-[0.98rem] leading-7" style={{ color: "var(--ds-text-secondary)" }}>
        Inner Pause is a calm space on your phone. A Pause is a short guided session of sound and slow breathing, tuned to how you feel, that helps you settle and
        come back to yourself. Use it before a hard conversation, when you can&rsquo;t sleep, or simply when you need a reset.
      </p>
    </section>
  );
}

const STEPS = [
  { title: "Tell it how you feel", body: "Pick a feeling, write a line, or just tap Pause.", image: "/landing/step-1.webp", alt: "The Inner Pause home screen with the Pause button" },
  { title: "Breathe with the sound", body: "Slow breaths guided on screen while the sound plays, a few minutes.", image: "/landing/step-2.webp", alt: "A Pause playing, with the breathing guide" },
  { title: "Notice the difference", body: "A gentle check in at the end. What helped stays in your private journal.", image: "/landing/step-3.webp", alt: "The check in at the end of a Pause" },
];

// How a Pause works, in the app's own screens.
function HowItWorks() {
  return (
    <section aria-labelledby="how-title" className="space-y-5">
      <p className="text-[0.8rem] font-semibold uppercase tracking-[0.14em]" style={{ color: "var(--ds-accent)" }}>
        How a Pause works
      </p>
      <h2 id="how-title" className="ds-display text-[1.75rem] leading-tight">
        Three steps, about three minutes
      </h2>
      <ol className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0">
        {STEPS.map((step, index) => (
          <li key={step.title} className="w-[72%] shrink-0 snap-center sm:w-auto">
            <div className="overflow-hidden rounded-[1.6rem] border shadow-sm" style={{ borderColor: "var(--ds-border)", background: "#1d1b4c" }}>
              <Image src={step.image} alt={step.alt} width={390} height={844} sizes="(min-width: 640px) 14rem, 72vw" className="h-auto w-full" />
            </div>
            <p className="mt-3 flex items-center gap-2 font-semibold">
              <span className="grid h-6 w-6 place-items-center rounded-full text-[0.75rem]" style={{ background: "var(--ds-accent-soft)", color: "var(--ds-accent)" }} aria-hidden="true">
                {index + 1}
              </span>
              {step.title}
            </p>
            <p className="mt-1 text-[0.88rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
              {step.body}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}

// On phones, once the hero's button is gone: the main button stays in reach.
function StickyCta({ href, show }: { href: string; show: boolean }) {
  return (
    <div
      aria-hidden={!show}
      className="fixed inset-x-0 bottom-0 z-40 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 transition-transform duration-300 md:hidden"
      style={{
        transform: show ? "translateY(0)" : "translateY(120%)",
        background: "linear-gradient(to top, var(--ds-bg) 60%, transparent)",
      }}
    >
      <Link
        href={href}
        tabIndex={show ? 0 : -1}
        onClick={() => ctaClick("sticky")}
        className="ds-tap mx-auto flex min-h-[3.25rem] max-w-[30rem] items-center justify-center rounded-full px-4 text-center text-[1rem] font-semibold"
        style={{ background: "#2b2766", color: "#fff", boxShadow: "0 10px 28px rgba(29,27,76,0.35)" }}
      >
        {PRIMARY_CTA}
      </Link>
    </div>
  );
}
