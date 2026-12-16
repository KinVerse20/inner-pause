"use client";

import { META_EVENT_MAP, META_PIXEL_PAGES, type AnalyticsEventName, type MetaEventName } from "@inner-pause/shared";

import { apiFetch } from "@/lib/api";
import { inAppBrowser, installPlatform, isStandalone, readSource } from "@/lib/install-prompt";

// Counting the funnel from an Instagram ad to a paying listener. Three places
// an event can go, each with its own rule:
//
// 1. Our own server (backend/src/events-store.ts), always: anonymous until
//    sign up, only names from the shared list and short labels, never what
//    anyone wrote or felt. Events the server sees happen itself (sign up,
//    login, checkout, purchase, the free Pause) aren't sent from here.
// 2. Meta's Pixel, only when the admin switched Meta on (Admin →
//    Advertising), the visitor allowed it (the cookie banner, when consent is
//    required), on public pages only (never inside the app, where an address
//    says what someone is doing), and only the few events Meta may have
//    (shared META_EVENT_MAP). Each carries the same event id the server's
//    Conversions API uses, so Meta counts it once.
// 3. PostHog, when NEXT_PUBLIC_POSTHOG_KEY is set at build time and the
//    visitor allowed it: no autocapture, no recordings, page paths only.
//
// See docs/ANALYTICS.md.

export const POSTHOG_KEY = (process.env.NEXT_PUBLIC_POSTHOG_KEY ?? "").trim();
export const POSTHOG_HOST = (process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://us.i.posthog.com").trim().replace(/\/$/, "");

export type AnalyticsEvent = AnalyticsEventName;
type Props = Record<string, string | number | boolean | null | undefined>;

/** Counted by the server where it happens; the app only tells Meta and PostHog. */
const SERVER_EVENTS = new Set<AnalyticsEvent>(["sign_up", "login", "checkout_opened", "purchase", "free_pause_started", "free_pause_completed"]);

const META_FOR = Object.fromEntries(Object.entries(META_EVENT_MAP).map(([meta, event]) => [event, meta])) as Partial<Record<AnalyticsEvent, MetaEventName>>;

interface PostHogLike {
  capture: (event: string, props?: Props) => void;
  identify: (id: string) => void;
  reset: () => void;
}

type Fbq = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  queue?: unknown[];
  loaded?: boolean;
  version?: string;
  push?: unknown;
  disablePushState?: boolean;
};

declare global {
  interface Window {
    fbq?: Fbq;
    _fbq?: Fbq;
    posthog?: PostHogLike;
  }
}

const isBrowser = () => typeof window !== "undefined";

// ---------------------------------------------------------------- identity

const ANON_KEY = "inner-pause:anon-id";

/** A random id this browser keeps, joining visits before sign up to the account. Nothing about the device is read. */
export function anonId(): string {
  if (!isBrowser()) return "";
  try {
    let id = window.localStorage.getItem(ANON_KEY);
    if (!id) {
      const bytes = crypto.getRandomValues(new Uint8Array(12));
      id = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
      window.localStorage.setItem(ANON_KEY, id);
    }
    return id;
  } catch {
    return "";
  }
}

function browserName() {
  const agent = window.navigator.userAgent;
  if (/instagram/i.test(agent)) return "instagram";
  if (/FBAN|FBAV/i.test(agent)) return "facebook";
  if (/SamsungBrowser/i.test(agent)) return "samsung";
  if (/EdgA?|EdgiOS/i.test(agent)) return "edge";
  if (/CriOS|Chrome/i.test(agent)) return "chrome";
  if (/FxiOS|Firefox/i.test(agent)) return "firefox";
  if (/Safari/i.test(agent)) return "safari";
  return "other";
}

const PAID_MEDIUMS = /^(cpc|ppc|paid|paid_social|paidsocial|ads?|cpm)$/i;

/** Where this visit came from and on what: sent with every batch, and with sign up and checkout. */
export function analyticsContext() {
  const source = readSource() ?? {};
  const utm = Object.fromEntries(
    (["source", "medium", "campaign", "content", "term"] as const).map((key) => [key, source[`utm_${key}`]]).filter(([, value]) => value),
  );
  return {
    anonId: anonId(),
    utm,
    paid: Boolean(source.fbclid) || PAID_MEDIUMS.test(source.utm_medium ?? ""),
    platform: installPlatform(),
    browser: browserName(),
    standalone: isStandalone(),
    inApp: inAppBrowser() ?? undefined,
  };
}

// ---------------------------------------------------------------- consent

const CONSENT_KEY = "inner-pause:consent";
const CONSENT_EVENT = "inner-pause:consent-change";

export interface Consent {
  /** Allowed measuring ads (Meta) and product analytics (PostHog). */
  marketing: boolean;
  at: string;
}

export function getConsent(): Consent | null {
  if (!isBrowser()) return null;
  try {
    const raw = window.localStorage.getItem(CONSENT_KEY);
    return raw ? (JSON.parse(raw) as Consent) : null;
  } catch {
    return null;
  }
}

export function setConsent(marketing: boolean) {
  try {
    window.localStorage.setItem(CONSENT_KEY, JSON.stringify({ marketing, at: new Date().toISOString() }));
  } catch {
    // Storage blocked: asked again next visit.
  }
  window.dispatchEvent(new Event(CONSENT_EVENT));
  // Signed in: the account remembers it too, so the server's Meta events follow it.
  void apiFetch("/api/profile/consent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ marketing }) }).catch(() => undefined);
  if (marketing) startThirdParties();
}

export function subscribeConsent(callback: () => void) {
  window.addEventListener(CONSENT_EVENT, callback);
  return () => window.removeEventListener(CONSENT_EVENT, callback);
}

// ---------------------------------------------------------------- config

export interface TrackingConfig {
  meta: { pixelId: string; events: MetaEventName[] } | null;
  consentRequired: boolean;
}

let config: TrackingConfig | null = null;
let configPromise: Promise<TrackingConfig> | null = null;

export function loadTrackingConfig(): Promise<TrackingConfig> {
  if (config) return Promise.resolve(config);
  configPromise ??= apiFetch("/api/config/tracking")
    .then((response) => (response.ok ? (response.json() as Promise<TrackingConfig>) : { meta: null, consentRequired: true }))
    .catch(() => ({ meta: null, consentRequired: true }))
    .then((value) => {
      config = value;
      return value;
    });
  return configPromise;
}

/** Something third-party may run: Meta is on, or PostHog has a key. */
export function hasThirdParties(value: TrackingConfig | null = config) {
  return Boolean(value?.meta || POSTHOG_KEY);
}

function allowed() {
  if (!config) return false;
  return !config.consentRequired || Boolean(getConsent()?.marketing);
}

const onMetaPage = () => META_PIXEL_PAGES.some((page) => window.location.pathname === page || window.location.pathname.startsWith(`${page}/`));

/** Starts Meta (on a public page) and PostHog once config and consent allow. Safe to call often. */
export function startThirdParties() {
  if (!isBrowser() || !config || !allowed()) return;
  if (config.meta && onMetaPage()) loadMetaPixel(config.meta.pixelId);
  if (POSTHOG_KEY) loadPostHog();
}

// ---------------------------------------------------------------- our server

let queue: Array<{ name: AnalyticsEvent; props?: Props; at: string }> = [];
let timer: number | null = null;

function flush(beacon = false) {
  if (!queue.length) return;
  const events = queue;
  queue = [];
  if (timer !== null) window.clearTimeout(timer);
  timer = null;
  const body = JSON.stringify({ events, context: analyticsContext() });
  if (beacon && navigator.sendBeacon) {
    navigator.sendBeacon("/api/events", new Blob([body], { type: "application/json" }));
    return;
  }
  void apiFetch("/api/events", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {
    // Offline: these few are let go rather than stored.
  });
}

if (isBrowser()) {
  window.addEventListener("pagehide", () => flush(true));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush(true);
  });
}

function sendToServer(event: AnalyticsEvent, props: Props) {
  const clean = Object.fromEntries(Object.entries(props).filter(([, value]) => value !== null && value !== undefined)) as Props;
  queue.push({ name: event, props: clean, at: new Date().toISOString() });
  if (queue.length >= 10) flush();
  else if (timer === null) timer = window.setTimeout(() => flush(), 2000);
}

// ---------------------------------------------------------------- track

export interface TrackOptions {
  /** Shared with the server's Conversions API event, so Meta counts it once. */
  eventId?: string;
}

export function track(event: AnalyticsEvent, props: Props = {}, options: TrackOptions = {}) {
  if (!isBrowser()) return;
  if (!SERVER_EVENTS.has(event)) sendToServer(event, props);
  if (!allowed()) return;
  try {
    window.posthog?.capture(event, props);
  } catch {}
  const meta = META_FOR[event];
  if (meta && window.fbq && config?.meta?.events.includes(meta) && onMetaPage()) {
    try {
      const money = typeof props.value === "number" ? { value: props.value, currency: "INR" } : {};
      window.fbq("track", meta, money, options.eventId ? { eventID: options.eventId } : undefined);
    } catch {}
  }
}

const LANDING_PAGES = ["/welcome", "/install"];

/** A route change: a landing view on public pages (ours and Meta's), a path-only page view for PostHog. */
export function trackPageView(path: string) {
  if (!isBrowser()) return;
  if (LANDING_PAGES.includes(path)) sendToServer("landing_view", { from: path.slice(1) });
  startThirdParties();
  if (!allowed()) return;
  try {
    window.posthog?.capture("$pageview", { $current_url: window.location.origin + path });
  } catch {}
  if (window.fbq && onMetaPage() && config?.meta?.events.includes("PageView")) {
    try {
      window.fbq("track", "PageView");
    } catch {}
  }
}

/** Joins this browser's PostHog visits to the account (its id only). */
export function identify(userId: string | null) {
  if (!isBrowser() || !POSTHOG_KEY || !allowed()) return;
  try {
    if (userId) window.posthog?.identify(userId);
    else window.posthog?.reset();
  } catch {}
}

/** Meta's browser cookie, for matching the server's events to the visit. */
export function metaBrowserId() {
  const match = isBrowser() ? document.cookie.match(/(?:^|;\s*)_fbp=([^;]+)/) : null;
  return match?.[1];
}

/** What sign up, sign in and checkout send along (backend arrivalOf). */
export function arrivalPayload() {
  return { context: analyticsContext(), marketingConsent: Boolean(getConsent()?.marketing), fbp: metaBrowserId() };
}

// ---------------------------------------------------------------- loaders

// Meta's loader, trimmed: automatic event collection off (autoConfig), and
// no automatic page views on in-app navigation (disablePushState), so Meta
// only ever hears what's sent on purpose.
function loadMetaPixel(pixelId: string) {
  if (window.fbq) return;
  const fbq: Fbq = function (...args: unknown[]) {
    if (fbq.callMethod) fbq.callMethod(...args);
    else fbq.queue!.push(args);
  };
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = "2.0";
  fbq.queue = [];
  fbq.disablePushState = true;
  window.fbq = fbq;
  window._fbq = fbq;
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.appendChild(script);
  fbq("set", "autoConfig", false, pixelId);
  fbq("init", pixelId);
}

function loadPostHog() {
  if (window.posthog) return;
  const waiting: Array<[keyof PostHogLike, unknown[]]> = [];
  window.posthog = {
    capture: (...args) => void waiting.push(["capture", args]),
    identify: (...args) => void waiting.push(["identify", args]),
    reset: (...args) => void waiting.push(["reset", args]),
  };
  void import("posthog-js")
    .then(({ default: posthog }) => {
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
      for (const [method, args] of waiting) (live[method] as (...rest: unknown[]) => void)(...args);
    })
    .catch(() => {
      window.posthog = undefined;
    });
}
