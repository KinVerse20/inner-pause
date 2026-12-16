"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { MAX_TELL_EMOTIONS, planFeelingStops, tellEmotions } from "@inner-pause/shared";

import {
  IconBell,
  IconBriefcase,
  IconBubbles,
  IconCheck,
  IconChevronDown,
  IconDownload,
  IconFeather,
  IconFocus,
  IconMic,
  IconMoon,
  IconPencil,
  IconPauseGlyph,
  IconReset,
  IconShield,
  IconSpark,
  IconWave,
} from "@/components/pause-icons";
import { ShareIcon } from "@/components/install-guide";
import { NavGuideIcon } from "@/components/nav-icons";
import { Reveal } from "@/components/reveal";
import { CHAKRA_GUIDE } from "@/lib/chakra-guide";
import { haptic } from "@/lib/haptics";
import { rememberSource } from "@/lib/install-prompt";
import { rupees } from "@/lib/pass-summary";
import { usePassOffer } from "@/lib/pass-client";
import { track } from "@/lib/analytics";
import { CENTRE_HEALING } from "@/lib/centre-healing";

// /welcome: where the Instagram ads land, and the page that has to sell the
// Pass on its own. It leads with what Inner Pause helps with and everything
// inside the app (real screens), lets people try the Pause it would make for
// them, then the price and honest answers. The way in is one floating button
// that stays in reach while they read, plus the buttons in the price and
// closing sections. Every button goes to /start, keeping the ad's utm_ tags
// and click id: sign up, then straight into the first Pause, free.

const FEELINGS = ["Anxiety", "Overthinking", "Overwhelm", "Sadness", "Anger", "Loneliness", "Self-doubt", "Lack of purpose"];
const PAUSE_SECONDS = 10 * 60;

const CENTRE = Object.fromEntries(CHAKRA_GUIDE.map((centre) => [centre.id, centre]));

const icon = "h-5 w-5";

// What people come with, and the part of the app that answers it.
const HELPS_WITH: Array<{ need: string; use: string; body: string; icon: ReactNode }> = [
  { need: "Can't switch off at night", use: "Sleep Pause · Rest path", body: "Let the day go and settle into rest.", icon: <IconMoon className={icon} /> },
  { need: "Thoughts that won't stop", use: "Tell it", body: "Write or say what's on your mind and get a Pause made for it.", icon: <IconBubbles className={icon} /> },
  { need: "Nervous before something big", use: "Moments · Coming up", body: "An interview, an exam, a first day, a big decision.", icon: <IconBriefcase className={icon} /> },
  { need: "Anger rising, or mid argument", use: "Moments · Happening now", body: "Make space before the next thing you say.", icon: <IconWave className={icon} /> },
  { need: "After a fight or hard news", use: "Moments · Just happened", body: "Come back to yourself before deciding what comes next.", icon: <IconReset className={icon} /> },
  { need: "Self-doubt holding you back", use: "Confidence path", body: "Fourteen days of one small, brave step at a time.", icon: <IconSpark className={icon} /> },
  { need: "Can't focus", use: "Focus Pause · Focus path", body: "Clear the noise and return to one thing.", icon: <IconFocus className={icon} /> },
  { need: "Everything feels too much", use: "All centres Pause", body: "One tap, seven minutes, and you're back on your feet.", icon: <IconPauseGlyph className={icon} /> },
];

interface Feature {
  id: string;
  eyebrow: string;
  title: string;
  body: string;
  points: string[];
  image: string;
  alt: string;
}

const FEATURES: Feature[] = [
  {
    id: "pauses",
    eyebrow: "Home",
    title: "A Pause for what you need right now",
    body: "Open the app and pick how you want to feel. Each Pause is 10 minutes of sound made for that feeling, with gentle words to guide you.",
    points: ["Six Pauses: Sleep, Reset, Focus, Confidence, Calm and Release", "The Pause button: all seven centres, root to crown, in 7 minutes", "Keeps playing while you move around the app"],
    image: "/landing/app-home.webp",
    alt: "The Inner Pause home screen with Pauses for Sleep, Reset, Focus, Confidence, Calm and Release",
  },
  {
    id: "tell",
    eyebrow: "Tell it",
    title: "Say what's on your mind. Get the right Pause.",
    body: "When you can't name it, just tell it. Type a few lines or speak, and Inner Pause shapes a Pause around what you're feeling.",
    points: ["Write or speak, in English or Hindi", `Or pick up to ${MAX_TELL_EMOTIONS} of ${tellEmotions.length} feelings, from anxiety to grief`, "Shows the energy centres linked to your feelings"],
    image: "/landing/app-tell.webp",
    alt: "The Tell it screen: write or speak what's on your mind, or choose how you feel",
  },
  {
    id: "moments",
    eyebrow: "Moments",
    title: "Ready for the moments that matter",
    body: "Before, during and after the big moments in life, let out what's going on, then take a Pause made for exactly that moment.",
    points: ["A box to write or say what you're feeling, kept in your journal", "Coming up (5 minutes): an interview, an exam, a big decision, with a reminder before it", "Happening now (3 minutes): an argument, a racing mind, anger rising", "Just happened (7 minutes): a fight, a mistake, hard news. Need longer? Add 5 more minutes"],
    image: "/landing/app-moments.webp",
    alt: "The Moments screen: Coming up, Happening now and Just happened",
  },
  {
    id: "practice",
    eyebrow: "Practice paths",
    title: "Build a skill in 14 days",
    body: "Calm that lasts comes from practice. Each path gives you a few quiet minutes and one small real-world task a day.",
    points: ["Five paths: Confidence, Uncertainty, Focus, Emotional Regulation and Rest", "Each day: a quick check in, a Pause and a task for your day", "A daily reminder on your phone, at the time you choose"],
    image: "/landing/app-practice.webp",
    alt: "The Practice screen with 14 day paths for Confidence, Uncertainty, Focus and Emotional Regulation",
  },
  {
    id: "sound",
    eyebrow: "The sound",
    title: "Sound that does the work for you",
    body: "Every Pause is tuned to the frequency of one of seven energy centres, and the screen tells you what it works on while it plays.",
    points: ["Ten sounds: rain, rainforest, ocean, wind, deep ambient, tuned piano and more", "Binaural, Mindspace and bilateral calm for headphones", "An optional breathing guide, if you'd like one"],
    image: "/landing/step-2.webp",
    alt: "A Pause playing, showing the energy centre, its frequency and what it works on",
  },
  {
    id: "journey",
    eyebrow: "Journey",
    title: "See how far you've come",
    body: "After each Pause, say how you feel. Your feelings, notes and Pauses become your own story, kept private.",
    points: ["A quick check in after every Pause", "A private journal you can write or speak into any time", "Your month by month story of what helped"],
    image: "/landing/step-3.webp",
    alt: "The check in after a Pause: how do you feel now?",
  },
];

const ALSO = [
  { title: "Reminders", body: "Gentle nudges you choose: a daily Pause, Practice, before a planned Moment.", icon: <IconBell className={icon} /> },
  { title: "Offline", body: "Save your Pauses for when there's no signal.", icon: <IconDownload className={icon} /> },
  { title: "Built-in guide", body: "How to use every part, in plain words.", icon: <NavGuideIcon active={false} className={icon} /> },
  { title: "Private", body: "Your journal is yours. No ads inside.", icon: <IconShield className={icon} /> },
];

const FAQ = [
  { q: "What exactly is Inner Pause?", a: "A calm companion on your phone. It gives you short guided Pauses of sound made for how you feel, Moments for the big events in life, 14 day Practice paths that build skills like confidence and focus, and a private journal of your progress." },
  { q: "How long does it take?", a: "A Pause from Home takes 10 minutes and the All centres Pause 7. When time is short, a Moment takes 3 to 7 minutes, with 5 more whenever you need them. A Practice day is a 5 or 10 minute Pause plus one small task." },
  { q: "Can I use it as a journal?", a: "Yes. Write or speak whatever is on your mind, any time, in English or Hindi. You can just let it out and close the app, or let Inner Pause shape a Pause around what you said. Your journal is private to you: nobody else reads it." },
  { q: "Do I need experience with meditation?", a: "No. There's nothing to get right. Press play, listen and follow the gentle words on screen." },
  { q: "Do I need headphones?", a: "Not for most sounds. Binaural, Mindspace and bilateral calm need them, and everything sounds richer with them." },
  { q: "What do the frequencies do?", a: "Each Pause is tuned to a frequency traditionally linked with one of seven energy centres. While it plays, the app shows what that frequency works on, such as fear at Root 396 Hz or overthinking at Third Eye 852 Hz. The research is still young, so we offer it as something gentle to try, not a promise." },
  { q: "What do I get free?", a: "One complete Pause when you create an account: the whole experience, start to finish. No card or payment details needed." },
  { q: "Do I need to download an app?", a: "No. Inner Pause works in your phone's browser, straight from this page, with nothing to download from an app store. If you like it, add it to your home screen and it opens like any other app: the steps for iPhone and Android are just above." },
  { q: "How does paying work?", a: "After your free Pause, the Inner Pause Pass opens everything for a year, paid once by UPI, card or netbanking. It never renews by itself, so there's nothing to cancel." },
  { q: "Is it a replacement for therapy?", a: "No. Inner Pause supports everyday wellbeing. It isn't medical or mental health care." },
];

const PASS_INCLUDES = [
  "Every Pause, as often as you need it",
  "Tell it, in English or Hindi",
  "Every Moment, before, during and after",
  "All five 14 day Practice paths",
  "All ten sounds and seven frequencies",
  "Journey, your journal and reminders",
];

export function WelcomeScreen() {
  const [search, setSearch] = useState("");
  const offer = usePassOffer();
  const endRef = useRef<HTMLElement>(null);
  const [atEnd, setAtEnd] = useState(false);

  useEffect(() => {
    rememberSource(window.location.search);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSearch(window.location.search);
  }, []);

  // The floating button steps aside when the closing section's own button is on screen.
  useEffect(() => {
    const end = endRef.current;
    if (!end || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setAtEnd(entry.isIntersecting), { threshold: 0.35 });
    observer.observe(end);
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
      <Hero />

      <main className="mx-auto w-full max-w-[34rem] space-y-24 px-4 pb-24 pt-16 sm:px-6 md:max-w-[60rem]">
        <Reveal>
          <HelpsWith />
        </Reveal>

        <Reveal>
          <LetItOutSection />
        </Reveal>

        <section id="inside" aria-labelledby="inside-title" className="scroll-mt-6 space-y-14">
          <Reveal>
            <SectionHead id="inside-title" eyebrow="Inside the app" title="Everything you get with Inner Pause" center>
              Six parts that work together, so there&rsquo;s always something that fits how you feel and how much time you have.
            </SectionHead>
          </Reveal>
          {FEATURES.map((feature, index) => (
            <Reveal key={feature.id}>
              <FeatureRow feature={feature} flip={index % 2 === 1} />
            </Reveal>
          ))}
          <Reveal>
            <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {ALSO.map((item) => (
                <li key={item.title} className="ds-card px-4 py-4">
                  <span className="grid h-10 w-10 place-items-center rounded-full" style={{ background: "var(--ds-accent-soft)", color: "var(--ds-accent)" }} aria-hidden="true">
                    {item.icon}
                  </span>
                  <p className="ds-h3 mt-3">{item.title}</p>
                  <p className="mt-1 text-[0.85rem] leading-5" style={{ color: "var(--ds-text-secondary)" }}>
                    {item.body}
                  </p>
                </li>
              ))}
            </ul>
          </Reveal>
        </section>

        <Reveal>
          <div className="mx-auto max-w-[40rem]">
            <FeelingPicker startHref={startHref} />
          </div>
        </Reveal>

        <Reveal>
          <div className="mx-auto max-w-[40rem]">
            <CentresBand />
          </div>
        </Reveal>

        <Reveal>
          <div className="mx-auto max-w-[40rem]">
            <Pricing startHref={startHref} offer={offer} />
          </div>
        </Reveal>

        <Reveal>
          <div className="mx-auto max-w-[40rem]">
            <InstallSteps />
          </div>
        </Reveal>

        <Reveal>
          <div className="mx-auto max-w-[40rem]">
            <Section eyebrow="Questions" title="Good to know">
              <div className="ds-card divide-y divide-[color:var(--ds-border)]">
                {FAQ.map((item) => (
                  <FaqItem key={item.q} question={item.q} answer={item.a} />
                ))}
              </div>
            </Section>
          </div>
        </Reveal>
      </main>

      <FinalCall startHref={startHref} offer={offer} sectionRef={endRef} />

      <FloatingCta href={startHref} hidden={atEnd} />

      <footer className="flex flex-wrap justify-center gap-x-5 gap-y-1 px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-6 text-[0.82rem] md:pb-8" style={{ color: "var(--ds-text-muted)" }}>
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

// What Inner Pause is and who it's for, next to the app itself. No button
// here: the floating one is already in reach.
function Hero() {
  return (
    <header
      className="relative overflow-hidden px-4 pt-[calc(2.25rem+env(safe-area-inset-top))] sm:px-6"
      style={{ background: "radial-gradient(120% 80% at 50% 0%, #3b3590 0%, #262357 50%, #1a1840 100%)", color: "var(--ds-on-navy)" }}
    >
      <span className="welcome-orb welcome-orb--a" aria-hidden="true" />
      <span className="welcome-orb welcome-orb--b" aria-hidden="true" />
      <div className="relative mx-auto grid max-w-[60rem] items-center gap-10 md:grid-cols-[1.1fr_0.9fr] md:gap-12">
        <div className="text-center md:pb-16 md:text-left">
          <p className="text-[0.78rem] font-semibold uppercase tracking-[0.34em]" style={{ color: "#C4B5FD" }}>
            Inner Pause
          </p>
          <h1 className="mt-5 text-[2.2rem] font-semibold leading-[1.08] tracking-[-0.02em] sm:text-[2.8rem]">
            Feel steadier in minutes, whatever the day brings.
          </h1>
          <p className="mx-auto mt-4 max-w-[28rem] text-[1.02rem] leading-7 md:mx-0" style={{ color: "var(--ds-on-navy-muted)" }}>
            A private place to let out what&rsquo;s on your mind, by writing or speaking, then a Pause of sound made for how you feel. Plus help for life&rsquo;s big moments and 14 day paths that build confidence, focus and calm.
          </p>
          <ul className="mx-auto mt-6 flex max-w-[28rem] flex-wrap justify-center gap-2 md:mx-0 md:justify-start" aria-label="Made for">
            {["Journaling", "Letting it out", "Overthinking", "Sleep", "Interviews & exams", "Anger"].map((need) => (
              <li key={need} className="rounded-full px-3 py-1.5 text-[0.82rem] font-medium" style={{ background: "rgba(196,181,253,0.14)", color: "#E4DCFF", boxShadow: "inset 0 0 0 1px rgba(196,181,253,0.25)" }}>
                {need}
              </li>
            ))}
          </ul>
          <a
            href="#helps"
            onClick={() => track("explore_clicked")}
            className="ds-tap mt-6 inline-flex min-h-11 items-center gap-1 text-[0.92rem] font-medium"
            style={{ color: "var(--ds-on-navy-muted)" }}
          >
            See how it helps
            <IconChevronDown className="h-4 w-4" />
          </a>
        </div>
        {/* The app itself: Home in front, a Pause playing beside it. Both
            phones whole and level at the bottom (founder's feedback,
            15 Dec 2026: they were cut off and out of line). */}
        <div className="relative mx-auto flex w-[min(84vw,21rem)] items-end justify-center pb-12 md:w-[24rem] md:pb-16">
          <div className="relative z-0 -mr-[10%] w-[47%] overflow-hidden rounded-[1.7rem] border-[5px] opacity-90 shadow-2xl" style={{ borderColor: "#0f0e2a", background: "#0f0e2a" }}>
            <Image src="/landing/step-2.webp" alt="A Pause playing in Inner Pause" width={600} height={1298} priority sizes="(min-width: 768px) 11.5rem, 40vw" className="h-auto w-full rounded-[1.4rem]" />
          </div>
          <div className="relative z-10 w-[55%] overflow-hidden rounded-[1.9rem] border-[5px] shadow-2xl" style={{ borderColor: "#0f0e2a", background: "#0f0e2a" }}>
            <Image src="/landing/app-home.webp" alt="The Inner Pause app: choose a Pause for Sleep, Reset, Focus, Confidence, Calm or Release" width={600} height={1298} priority sizes="(min-width: 768px) 13.5rem, 46vw" className="h-auto w-full rounded-[1.6rem]" />
          </div>
        </div>
      </div>
    </header>
  );
}

function HelpsWith() {
  return (
    <section id="helps" aria-labelledby="helps-title" className="scroll-mt-6 space-y-6">
      <SectionHead id="helps-title" eyebrow="How it helps" title="Whatever you're carrying, there's a Pause for it" center>
        Find what you&rsquo;re going through, and the part of Inner Pause made for it.
      </SectionHead>
      <ul className="grid gap-3 sm:grid-cols-2 md:grid-cols-4">
        {HELPS_WITH.map((item) => (
          <li key={item.need} className="ds-card flex flex-col px-4 py-4">
            <span className="grid h-10 w-10 place-items-center rounded-full" style={{ background: "var(--ds-accent-soft)", color: "var(--ds-accent)" }} aria-hidden="true">
              {item.icon}
            </span>
            <p className="ds-h3 mt-3">{item.need}</p>
            <p className="mt-1 flex-1 text-[0.86rem] leading-5" style={{ color: "var(--ds-text-secondary)" }}>
              {item.body}
            </p>
            <p className="mt-3 text-[0.78rem] font-semibold uppercase tracking-[0.06em]" style={{ color: "var(--ds-accent)" }}>
              {item.use}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Founder's feedback, 15 Dec 2026: sell Inner Pause as somewhere to journal
// and let it all out, not only as sound.
const LET_IT_OUT: Array<{ title: string; body: string; icon: ReactNode }> = [
  { title: "Write or speak, any time", body: "Type it or say it out loud, in English or Hindi. Messy is fine. Every word is kept in your journal.", icon: <IconPencil className={icon} /> },
  { title: "Let it out in the moment", body: "Before an interview, mid argument, after hard news: a box to say what's going on, then a Pause to settle you.", icon: <IconMic className={icon} /> },
  { title: "Feel lighter", body: "Just let it out and close the app, or let Inner Pause shape a Pause around what you said.", icon: <IconFeather className={icon} /> },
  { title: "Private to you", body: "Your journal is yours. Nobody else reads it, and there are no ads inside.", icon: <IconShield className={icon} /> },
];

function LetItOutSection() {
  return (
    <section id="journal" aria-labelledby="journal-title" className="scroll-mt-6 grid items-center gap-8 md:grid-cols-[0.9fr_1.1fr] md:gap-14">
      <div className="mx-auto w-[min(64vw,15.5rem)] md:order-1 md:w-[17rem]">
        <div className="overflow-hidden rounded-[2rem] border-[5px] shadow-xl" style={{ borderColor: "#1d1b4c", background: "#1d1b4c" }}>
          <Image src="/landing/app-tell.webp" alt="Writing or speaking what's on your mind in Inner Pause" width={600} height={1298} sizes="(min-width: 768px) 17rem, 64vw" className="h-auto w-full rounded-[1.6rem]" />
        </div>
      </div>
      <div className="md:order-2">
        <p className="ds-label text-center uppercase md:text-left" style={{ color: "var(--ds-accent)" }}>
          Journal and let it out
        </p>
        <h2 id="journal-title" className="ds-display mt-2 text-center text-[1.75rem] leading-tight sm:text-[2rem] md:text-left">
          Get it out of your head
        </h2>
        <p className="mt-3 text-center text-[0.98rem] leading-7 md:text-left" style={{ color: "var(--ds-text-secondary)" }}>
          Some days you don&rsquo;t need advice. You need somewhere to put it all. Inner Pause is a private journal you can write or speak into, whenever it builds up.
        </p>
        <ul className="mt-5 grid gap-3 sm:grid-cols-2">
          {LET_IT_OUT.map((item) => (
            <li key={item.title} className="ds-card px-4 py-4">
              <span className="grid h-10 w-10 place-items-center rounded-full" style={{ background: "var(--ds-accent-soft)", color: "var(--ds-accent)" }} aria-hidden="true">
                {item.icon}
              </span>
              <p className="ds-h3 mt-3">{item.title}</p>
              <p className="mt-1 text-[0.86rem] leading-5" style={{ color: "var(--ds-text-secondary)" }}>
                {item.body}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function FeatureRow({ feature, flip }: { feature: Feature; flip: boolean }) {
  const headingId = `feature-${feature.id}`;
  return (
    <article aria-labelledby={headingId} className="grid items-center gap-7 md:grid-cols-2 md:gap-14">
      <div className={`mx-auto w-[min(64vw,15.5rem)] md:w-[17rem] ${flip ? "md:order-2" : ""}`}>
        <div className="overflow-hidden rounded-[2rem] border-[5px] shadow-xl" style={{ borderColor: "#1d1b4c", background: "#1d1b4c" }}>
          <Image src={feature.image} alt={feature.alt} width={600} height={1298} sizes="(min-width: 768px) 17rem, 64vw" className="h-auto w-full rounded-[1.6rem]" />
        </div>
      </div>
      <div className={flip ? "md:order-1" : ""}>
        <p className="ds-label uppercase" style={{ color: "var(--ds-accent)" }}>
          {feature.eyebrow}
        </p>
        <h3 id={headingId} className="ds-display mt-2 text-[1.6rem] leading-tight">
          {feature.title}
        </h3>
        <p className="mt-3 text-[0.98rem] leading-7" style={{ color: "var(--ds-text-secondary)" }}>
          {feature.body}
        </p>
        <ul className="mt-4 space-y-2.5">
          {feature.points.map((point) => (
            <li key={point} className="flex gap-2.5 text-[0.95rem] leading-6">
              <IconCheck className="mt-1 h-4 w-4 shrink-0" style={{ color: "var(--ds-accent)" }} />
              {point}
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}

function Pricing({ startHref, offer }: { startHref: string; offer: Offer }) {
  const onOffer = offer.priceInr < offer.listPriceInr;
  const off = onOffer ? Math.round((1 - offer.priceInr / offer.listPriceInr) * 100) : 0;
  return (
    <section id="pricing" aria-labelledby="pricing-title" className="scroll-mt-6 space-y-4">
      <SectionHead id="pricing-title" eyebrow="Simple pricing" title="One Pass. Everything inside.">
        Start with one full Pause, free. If it helps, one payment opens all of Inner Pause for a year.
      </SectionHead>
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
        <ul className="mt-5 grid gap-2 sm:grid-cols-2">
          {PASS_INCLUDES.map((item) => (
            <li key={item} className="flex gap-2.5 text-[0.93rem] leading-6">
              <IconCheck className="mt-1 h-4 w-4 shrink-0" style={{ color: "#C4B5FD" }} />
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
      <ol className="grid gap-3 sm:grid-cols-3">
        {[
          ["Create an account", "Your first Pause is free, start to finish. No card needed."],
          ["Decide if it helps", "Nothing to install. Add it to your home screen if you like it."],
          ["Pay once for the year", "By UPI, card or netbanking. It never renews by itself."],
        ].map(([title, body], index) => (
          <li key={title} className="ds-card px-4 py-4">
            <span className="grid h-7 w-7 place-items-center rounded-full text-[0.8rem] font-semibold" style={{ background: "var(--ds-accent-soft)", color: "var(--ds-accent)" }} aria-hidden="true">
              {index + 1}
            </span>
            <p className="ds-h3 mt-2.5">{title}</p>
            <p className="mt-1 text-[0.86rem] leading-5" style={{ color: "var(--ds-text-secondary)" }}>
              {body}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function FinalCall({ startHref, offer, sectionRef }: { startHref: string; offer: Offer; sectionRef: React.RefObject<HTMLElement | null> }) {
  return (
    <section ref={sectionRef} className="relative overflow-hidden px-4 py-16 text-center" style={{ background: "radial-gradient(90% 80% at 50% 100%, #3b3590 0%, #1d1b4c 70%)", color: "var(--ds-on-navy)" }}>
      <span className="welcome-orb welcome-orb--b" aria-hidden="true" />
      <div className="relative mx-auto max-w-[26rem]">
        <h2 className="text-[1.8rem] font-semibold leading-tight tracking-[-0.01em]">Your next few minutes could feel different.</h2>
        <p className="mt-3 text-[0.98rem] leading-7" style={{ color: "var(--ds-on-navy-muted)" }}>
          No app to download. Create an account and your first Pause is on us. Then {rupees(offer.priceInr)} for a whole year, if it helps.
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

// The way in, floating over the page from the first screen to the last.
function FloatingCta({ href, hidden }: { href: string; hidden: boolean }) {
  return (
    <div
      aria-hidden={hidden}
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] transition-[transform,opacity] duration-300 md:justify-end md:px-8 md:pb-8"
      style={{ transform: hidden ? "translateY(140%)" : undefined, opacity: hidden ? 0 : 1 }}
    >
      <Link
        href={href}
        tabIndex={hidden ? -1 : 0}
        onClick={() => ctaClick("floating")}
        className="welcome-float ds-tap pointer-events-auto inline-flex min-h-[3.5rem] items-center gap-3 rounded-full py-1.5 pl-1.5 pr-5 text-[0.98rem] font-semibold"
      >
        <span className="welcome-float-icon relative grid h-11 w-11 shrink-0 place-items-center rounded-full" aria-hidden="true">
          <IconPauseGlyph className="h-5 w-5" />
        </span>
        {PRIMARY_CTA}
      </Link>
    </div>
  );
}

const IPHONE_STEPS: ReactNode[] = [
  <>Open <strong>theinnerpause.com</strong> in <strong>Safari</strong></>,
  <>Tap <ShareIcon /> <strong>Share</strong> at the bottom of the screen</>,
  <>Scroll down, tap <strong>Add to Home Screen</strong>, then <strong>Add</strong></>,
  <>Open Inner Pause from your Home Screen</>,
];

const ANDROID_STEPS: ReactNode[] = [
  <>Open <strong>theinnerpause.com</strong> in <strong>Chrome</strong></>,
  <>Tap the menu <strong aria-label="three dots">⋮</strong> at the top right</>,
  <>Tap <strong>Install app</strong> (or <strong>Add to Home screen</strong>), then <strong>Install</strong></>,
  <>Open Inner Pause from your home screen</>,
];

// Putting it on the home screen, for both phones, so nobody has to guess.
// The words follow components/install-guide.tsx, which the app shows after
// the first Pause for the phone it's on.
function InstallSteps() {
  const platforms = [
    { id: "iphone", title: "iPhone", note: "Safari", steps: IPHONE_STEPS },
    { id: "android", title: "Android", note: "Chrome", steps: ANDROID_STEPS },
  ];
  return (
    <section id="install" aria-labelledby="install-title" className="scroll-mt-6 space-y-4">
      <SectionHead id="install-title" eyebrow="Like an app" title="Put it on your home screen">
        No app store and no download. Add Inner Pause to your home screen and it opens full screen, like any other app. After your free Pause, the app shows
        you these steps for your phone too.
      </SectionHead>
      <div className="grid gap-3 sm:grid-cols-2">
        {platforms.map((platform) => (
          <div key={platform.id} className="ds-card px-5 py-5">
            <p className="flex items-baseline justify-between gap-2">
              <span className="ds-h3">{platform.title}</span>
              <span className="text-[0.8rem] font-medium" style={{ color: "var(--ds-text-muted)" }}>
                in {platform.note}
              </span>
            </p>
            <ol className="mt-3 space-y-3 text-[0.9rem] leading-6">
              {platform.steps.map((step, index) => (
                <li key={index} className="flex gap-3">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-[0.8rem] font-semibold" style={{ background: "var(--ds-accent-soft)", color: "var(--ds-accent)" }} aria-hidden="true">
                    {index + 1}
                  </span>
                  <span className="pt-0.5">{step}</span>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
      <div className="ds-card px-5 py-4 text-[0.9rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
        <p className="ds-h3" style={{ color: "var(--ds-text)" }}>
          Opened this from Instagram?
        </p>
        <p className="mt-1">
          Apps can&rsquo;t be installed from inside Instagram. Tap the menu at the top right (<strong style={{ color: "var(--ds-text)" }}>•••</strong> on iPhone,{" "}
          <strong style={{ color: "var(--ds-text)" }}>⋮</strong> on Android) and choose <strong style={{ color: "var(--ds-text)" }}>Open in external browser</strong>{" "}
          (on Android it may say <strong style={{ color: "var(--ds-text)" }}>Open in Chrome</strong>), then follow the steps above.
        </p>
        <p className="mt-2">On iPhone, reminders and notifications work once Inner Pause is on your Home Screen.</p>
      </div>
    </section>
  );
}

function SectionHead({ id, eyebrow, title, center, children }: { id: string; eyebrow: string; title: string; center?: boolean; children?: ReactNode }) {
  return (
    <div className={center ? "mx-auto max-w-[36rem] text-center" : undefined}>
      <p className="ds-label uppercase" style={{ color: "var(--ds-accent)" }}>
        {eyebrow}
      </p>
      <h2 id={id} className="ds-display mt-2 text-[1.85rem] leading-tight">
        {title}
      </h2>
      {children ? (
        <p className="mt-2.5 text-[0.98rem] leading-7" style={{ color: "var(--ds-text-secondary)" }}>
          {children}
        </p>
      ) : null}
    </div>
  );
}

function Section({ eyebrow, title, children }: { eyebrow: string; title: string; children: ReactNode }) {
  const id = `welcome-${title.toLowerCase().replace(/[^a-z]+/g, "-")}`;
  return (
    <section aria-labelledby={id} className="space-y-4">
      <SectionHead id={id} eyebrow={eyebrow} title={title} />
      {children}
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
    <Section eyebrow="Try it now" title="See the Pause it would make for you">
      <p className="-mt-1 text-[0.95rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
        How are you, right now? Choose up to {MAX_TELL_EMOTIONS} feelings and see the Pause Inner Pause would shape around them.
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
    <Section eyebrow="Behind every Pause" title="Seven centres, seven frequencies">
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

/** The landing page's start link with the feelings picked: /start makes that Pause after sign up. */
function withFeelings(href: string, feelings: string[]) {
  const url = new URL(href, "https://theinnerpause.com");
  if (feelings.length) url.searchParams.set("feelings", feelings.join(","));
  return `${url.pathname}${url.search}`;
}

