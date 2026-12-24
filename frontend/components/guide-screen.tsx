"use client";

import Link from "next/link";
import type { ReactNode } from "react";


import { PauseShell } from "@/components/pause-shell";
import { IconChevronRight, IconFeather, IconMic, IconPencil, IconSliders } from "@/components/pause-icons";
import { GuideIcon, NavHomeIcon, NavMomentsIcon, NavPracticeIcon, NavYouIcon } from "@/components/nav-icons";
import { Stagger, StaggerItem } from "@/components/reveal";
import { YouScreenHeader } from "@/components/settings-row";
import { CHAKRA_GUIDE } from "@/lib/chakra-guide";
import { ALL_CENTRES_SUMMARY, CENTRE_HEALING } from "@/lib/centre-healing";
import { showIntroTour } from "@/components/intro-tour";
import { haptic } from "@/lib/haptics";
import { rupees } from "@/lib/pass-summary";
import { usePassOffer } from "@/lib/pass-client";

// Guide (a tab of its own): what Inner Pause is, how it helps, and how to
// use each part, with a way to try each one. Plain words, nothing promised
// that the app doesn't do.

const HELPS: Array<{ title: string; body: string }> = [
  { title: "Calm down in minutes", body: "When you feel upset, a short Pause of music and slow breathing helps you calm down." },
  { title: "Be ready for big moments", body: "Before an interview, during a fight or after a bad day, there is a Pause for it." },
  { title: "Make it a daily habit", body: "A 14 day Practice path gives you a few quiet minutes and one small task every day." },
  { title: "See your own story", body: "Journey keeps what you felt, what you wrote and what helped you. You can look back any time." },
];

interface Step {
  title: string;
  body: string;
  icon: ReactNode;
  href?: string;
  cta?: string;
}

const icon = "h-5 w-5";

const STEPS: Step[] = [
  {
    title: "Take a Pause",
    body: "On Home, tap what you need: Sleep, Calm, Focus and more. Or tap Wellbeing, the button in the middle at the bottom. It plays music for all seven chakras, one by one.",
    icon: <NavHomeIcon active={false} className={icon} />,
    href: "/",
    cta: "Go to Home",
  },
  {
    title: "Tell Inner Pause what's on your mind",
    body: "Write it, say it or pick up to four feelings. You will get a Pause made for how you feel.",
    icon: <IconPencil className={icon} />,
    href: "/tell",
    cta: "Tell it now",
  },
  {
    title: "Use Moments for big events",
    body: "Choose Coming up, Happening now or Just happened. Then pick what it is and start your Pause.",
    icon: <NavMomentsIcon active={false} className={icon} />,
    href: "/moments",
    cta: "Open Moments",
  },
  {
    title: "Follow a Practice path",
    body: "Pick a path, such as Confidence or Sleep. Every day you answer a few questions, listen for a few minutes and get one small task.",
    icon: <NavPracticeIcon active={false} className={icon} />,
    href: "/practice",
    cta: "See the paths",
  },
  {
    title: "During a Pause",
    body: "Choose how long it plays: 10 minutes, 30 minutes, 1 hour or until you stop it. Tap Sound to change the music. Tap the arrow at the top to use the app while the music plays.",
    icon: <IconSliders className={icon} />,
  },
  {
    title: "After a Pause",
    body: "Tell us how you feel now. Add a few words if you like. They are saved in Journey, and you can write there any time.",
    icon: <NavYouIcon active={false} className={icon} />,
    href: "/journey",
    cta: "Open Journey",
  },
];

const TIPS = [
  "Headphones make it better. For Binaural and Mindspace you need them.",
  "Sit or lie down in a quiet place. Your eyes can be open or closed.",
  "Do your Practice at the same time every day. The reminder can help you.",
  "You cannot do it wrong. If your mind goes somewhere else, come back to the music.",
];

export function GuideScreen() {
  const offer = usePassOffer();
  return (
    <PauseShell>
      <Stagger className="space-y-7 pb-4 pt-2">
        <StaggerItem>
          <div>
            <YouScreenHeader title="Guide" Icon={GuideIcon} tone="var(--ds-accent)" />
            <p className="mt-3 text-[0.95rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
              Inner Pause plays calming music for how you feel. Listen, breathe slowly and feel better in a few minutes.
            </p>
            <button
              type="button"
              onClick={() => {
                haptic("tap");
                showIntroTour();
              }}
              className="ds-tap -mb-2 mt-1 inline-flex min-h-11 items-center gap-1 text-[0.9rem] font-semibold"
              style={{ color: "var(--ds-accent)" }}
            >
              Show the introduction again
              <IconChevronRight className="h-4 w-4" />
            </button>
          </div>
        </StaggerItem>

        <StaggerItem>
          <Section id="guide-helps" title="How it helps you">
            <ul className="grid gap-3 sm:grid-cols-2">
              {HELPS.map((item) => (
                <li key={item.title} className="ds-card px-4 py-4">
                  <span className="flex items-center gap-2.5">
                    <IconFeather className="h-4 w-4 shrink-0" style={{ color: "var(--ds-accent)" }} />
                    <span className="ds-h3">{item.title}</span>
                  </span>
                  <p className="mt-1.5 text-[0.9rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
                    {item.body}
                  </p>
                </li>
              ))}
            </ul>
          </Section>
        </StaggerItem>

        <StaggerItem>
          <Section id="guide-how" title="How to use it">
            <ol className="ds-card divide-y divide-[color:var(--ds-border)]">
              {STEPS.map((step, index) => (
                <li key={step.title} className="flex gap-3.5 px-4 py-4">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full" style={{ background: "var(--ds-accent-soft)", color: "var(--ds-accent)" }} aria-hidden="true">
                    {step.icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="ds-label block uppercase" style={{ color: "var(--ds-text-muted)" }}>
                      Step {index + 1}
                    </span>
                    <span className="ds-h3 mt-0.5 block">{step.title}</span>
                    <span className="mt-1 block text-[0.9rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
                      {step.body}
                    </span>
                    {step.href && step.cta ? (
                      <Link
                        href={step.href}
                        onClick={() => haptic("tap")}
                        className="ds-tap -mb-2 mt-1 inline-flex min-h-11 items-center gap-1 text-[0.9rem] font-semibold"
                        style={{ color: "var(--ds-accent)" }}
                      >
                        {step.cta}
                        <IconChevronRight className="h-4 w-4" />
                      </Link>
                    ) : null}
                  </span>
                </li>
              ))}
            </ol>
          </Section>
        </StaggerItem>

        <StaggerItem>
          <Section id="guide-sound" title="Sound and frequencies">
            <div className="ds-card px-4 py-4">
              <p className="text-[0.9rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
                There are seven chakras, or energy centres, in the body. Each one has its own sound frequency. Every Pause uses the frequency for how you feel, and the screen tells you what it helps with.
              </p>
              <ul className="mt-3 space-y-2.5" aria-label="The seven energy centres">
                {[...CHAKRA_GUIDE].reverse().map((centre) => {
                  const healing = CENTRE_HEALING[centre.id];
                  return (
                    <li key={centre.id} className="flex gap-2.5 text-[0.88rem] leading-5">
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: centre.color }} aria-hidden="true" />
                      <span style={{ color: "var(--ds-text-secondary)" }}>
                        <span className="font-semibold" style={{ color: "var(--ds-text)" }}>
                          {centre.name} <span className="ds-num">{centre.frequencyHz} Hz</span>
                        </span>{" "}
                        · {healing.healing}. {healing.helps}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-3 text-[0.88rem] leading-5" style={{ color: "var(--ds-text-secondary)" }}>
                <span className="font-semibold" style={{ color: "var(--ds-text)" }}>
                  The Wellbeing button:
                </span>{" "}
                {ALL_CENTRES_SUMMARY}
              </p>
              <Link href="/chakras" onClick={() => haptic("tap")} className="ds-tap -mb-2 mt-2 inline-flex min-h-11 items-center gap-1 text-[0.9rem] font-semibold" style={{ color: "var(--ds-accent)" }}>
                Read about the energy centres
                <IconChevronRight className="h-4 w-4" />
              </Link>
            </div>
          </Section>
        </StaggerItem>

        <StaggerItem>
          <Section id="guide-pass" title="Your trial and the Pass">
            <div className="ds-card px-4 py-4">
              <p className="text-[0.9rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
                You can look around the whole app for free. You can play a 5-minute Calm Pause without an account. With a new account you get any 2 Pauses free. You do not need a card. After that, the Inner Pause Pass opens everything for one year
                {offer.priceInr < offer.listPriceInr ? (
                  <>
                    {" "}for <s>{rupees(offer.listPriceInr)}</s> <span className="font-semibold" style={{ color: "var(--ds-text)" }}>{rupees(offer.priceInr)}</span>.
                  </>
                ) : (
                  <> for {rupees(offer.priceInr)}.</>
                )}{" "}
                You pay once. It does not renew on its own.
              </p>
              <Link href="/profile/pass" onClick={() => haptic("tap")} className="ds-tap -mb-2 mt-1 inline-flex min-h-11 items-center gap-1 text-[0.9rem] font-semibold" style={{ color: "var(--ds-accent)" }}>
                See the Pass
                <IconChevronRight className="h-4 w-4" />
              </Link>
            </div>
          </Section>
        </StaggerItem>

        <StaggerItem>
          <Section id="guide-tips" title="Tips">
            <ul className="ds-card space-y-2.5 px-4 py-4">
              {TIPS.map((tip) => (
                <li key={tip} className="flex gap-2.5 text-[0.9rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
                  <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: "var(--ds-accent)" }} aria-hidden="true" />
                  {tip}
                </li>
              ))}
            </ul>
          </Section>
        </StaggerItem>

        <StaggerItem className="space-y-3">
          <p className="text-[0.85rem] leading-6" style={{ color: "var(--ds-text-muted)" }}>
            Inner Pause helps with everyday wellbeing. It does not replace a doctor or a therapist.
          </p>
          <Link href="/tell" onClick={() => haptic("tap")} className="ds-filled ds-tap flex w-full items-center justify-center gap-2">
            <IconMic className="h-4 w-4" />
            Tell us what&rsquo;s on your mind
          </Link>
        </StaggerItem>
      </Stagger>
    </PauseShell>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-3">
      <h2 id={id} className="ds-label uppercase" style={{ color: "var(--ds-text-muted)" }}>
        {title}
      </h2>
      {children}
    </section>
  );
}
