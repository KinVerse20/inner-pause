"use client";

// Counting the funnel: how many people land, start their first Pause, sign
// up and buy (founder, 9 Dec). Two tools, each off until its key is set at
// build time:
//   NEXT_PUBLIC_META_PIXEL_ID   Meta Pixel, so Instagram ads can find more
//                               people like the ones who sign up and buy
//   NEXT_PUBLIC_POSTHOG_KEY     PostHog, to see where people drop off
//   NEXT_PUBLIC_POSTHOG_HOST    optional, default https://us.i.posthog.com
//
// Nothing personal is sent: no email, no name, no phone, nothing anyone
// writes or says. PostHog gets the account id once signed in, so one
// person's visits join up. See docs/ANALYTICS.md for the events.

export const META_PIXEL_ID = (process.env.NEXT_PUBLIC_META_PIXEL_ID ?? "").trim();
export const POSTHOG_KEY = (process.env.NEXT_PUBLIC_POSTHOG_KEY ?? "").trim();
export const POSTHOG_HOST = (process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://us.i.posthog.com").trim().replace(/\/$/, "");

export const analyticsEnabled = () => Boolean(META_PIXEL_ID || POSTHOG_KEY);

/** The funnel, in order. */
export type AnalyticsEvent =
  | "landing_cta" // tapped "Try 3 days free" on /welcome or /install
  | "sign_up" // created an account
  | "trial_started" // older accounts: confirmed the first Pause, the free days begin
  | "free_pause_started" // newer accounts: the free Pause began
  | "free_pause_completed" // the free Pause reached its check in (it's used)
  | "first_pause_done_viewed" // the screen after the free Pause
  | "pass_offer_clicked" // "Get the Pass" on an offer (from)
  | "install_prompt_shown" // an install guide was shown (from, method)
  | "install_clicked" // tapped Install / Open in Chrome (from, method)
  | "install_completed" // the browser reported the app installed
  | "pause_started" // any Pause began playing
  | "pause_completed" // reached the check in
  | "trial_ended_gate" // saw "Your free days are over"
  | "pass_viewed" // opened the Pass page
  | "checkout_opened" // opened Razorpay
  | "purchase"; // paid for the Pass

type Props = Record<string, string | number | boolean | null | undefined>;

interface PostHogLike {
  capture: (event: string, props?: Props) => void;
  identify: (id: string) => void;
  reset: () => void;
}

type Fbq = ((...args: unknown[]) => void) & { callMethod?: (...args: unknown[]) => void; queue?: unknown[]; loaded?: boolean; version?: string; push?: unknown };

declare global {
  interface Window {
    fbq?: Fbq;
    _fbq?: Fbq;
    posthog?: PostHogLike;
  }
}

// Meta's standard events, so ads can optimise for them.
const META_STANDARD: Partial<Record<AnalyticsEvent, string>> = {
  sign_up: "CompleteRegistration",
  trial_started: "StartTrial",
  pass_viewed: "ViewContent",
  checkout_opened: "InitiateCheckout",
  purchase: "Purchase",
};

export function track(event: AnalyticsEvent, props: Props = {}) {
  if (typeof window === "undefined" || !analyticsEnabled()) return;
  try {
    window.posthog?.capture(event, props);
  } catch {}
  try {
    if (!window.fbq) return;
    const standard = META_STANDARD[event];
    const money = typeof props.value === "number" ? { value: props.value, currency: "INR" } : undefined;
    if (standard) window.fbq("track", standard, money ?? (event === "trial_started" ? { value: 0, currency: "INR", predicted_ltv: 0 } : {}));
    else window.fbq("trackCustom", event, props);
  } catch {}
}

/** A page view: called on every route change. */
export function trackPageView(path: string) {
  if (typeof window === "undefined" || !analyticsEnabled()) return;
  try {
    window.posthog?.capture("$pageview", { $current_url: window.location.origin + path });
  } catch {}
  try {
    window.fbq?.("track", "PageView");
  } catch {}
}

/** Joins this browser's visits to the account (its id only). */
export function identify(userId: string | null) {
  if (typeof window === "undefined" || !POSTHOG_KEY) return;
  try {
    if (userId) window.posthog?.identify(userId);
    else window.posthog?.reset();
  } catch {}
}

// The two tools' own loaders, trimmed to what this app uses. They queue
// calls until the script arrives, so nothing is lost on a slow connection.
export function loadMetaPixel() {
  if (!META_PIXEL_ID || typeof window === "undefined" || window.fbq) return;
  const fbq: Fbq = function (...args: unknown[]) {
    if (fbq.callMethod) fbq.callMethod(...args);
    else fbq.queue!.push(args);
  };
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = "2.0";
  fbq.queue = [];
  window.fbq = fbq;
  window._fbq = fbq;
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.appendChild(script);
  fbq("init", META_PIXEL_ID);
}

export function loadPostHog() {
  if (!POSTHOG_KEY || typeof window === "undefined" || window.posthog) return;
  // Calls made before the library arrives wait here, then replay.
  const queue: Array<[keyof PostHogLike, unknown[]]> = [];
  const waiting: PostHogLike = {
    capture: (...args) => void queue.push(["capture", args]),
    identify: (...args) => void queue.push(["identify", args]),
    reset: (...args) => void queue.push(["reset", args]),
  };
  window.posthog = waiting;
  void import("posthog-js")
    .then(({ default: posthog }) => {
      // Page views are sent by the app on each route change; no autocapture
      // of what people type, no session recordings.
      posthog.init(POSTHOG_KEY, {
        api_host: POSTHOG_HOST,
        capture_pageview: false,
        capture_pageleave: false,
        autocapture: false,
        disable_session_recording: true,
        person_profiles: "identified_only",
      });
      const live = posthog as unknown as PostHogLike;
      window.posthog = live;
      for (const [method, args] of queue) (live[method] as (...rest: unknown[]) => void)(...args);
    })
    .catch(() => {
      window.posthog = undefined;
    });
}
