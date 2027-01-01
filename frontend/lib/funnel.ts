"use client";

import { funnelVariantOf, type FunnelStep, type FunnelVariant } from "@inner-pause/shared";

import { apiFetch } from "@/lib/api";
import { variantFromSearch } from "@/lib/landing-variants";

// The ad funnel's server counts (shared/src/funnel.ts, backend/src/
// funnel-store.ts). What goes: the step, the landing version (v_a1 / v_b1 /
// v_generic) and a random id this browser keeps for the funnel alone (not
// the analytics id, so the two never join). Each step is sent once per
// browser; the server keeps one per step anyway. Sign up, checkout and
// purchase are recorded by the server: funnelSession() rides along with
// those requests.

const SID_KEY = "inner-pause:funnel-id";
const VARIANT_KEY = "inner-pause:funnel-variant";
const SENT_KEY = "inner-pause:funnel-sent";

const isBrowser = () => typeof window !== "undefined";

function read(key: string) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage blocked: the server's one-per-session rule still holds for this page.
  }
}

let memorySid = "";

function funnelId(): string {
  const stored = read(SID_KEY);
  if (stored) return stored;
  memorySid ||= Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
  write(SID_KEY, memorySid);
  return memorySid;
}

/** The landing page opened: remembers its version (an ad's one wins over the usual one). */
export function rememberFunnelVariant(search: string) {
  const fromAd = variantFromSearch(search)?.code;
  const stored = read(VARIANT_KEY);
  if (fromAd && (!stored || stored === "v_generic")) write(VARIANT_KEY, fromAd);
  else if (!stored) write(VARIANT_KEY, "v_generic");
}

export function funnelVariant(): FunnelVariant {
  return funnelVariantOf(read(VARIANT_KEY));
}

/** What sign up, checkout and the payment check send along (the server records those steps). */
export function funnelSession(): { sid: string; variant: FunnelVariant } | undefined {
  if (!isBrowser()) return undefined;
  return { sid: funnelId(), variant: funnelVariant() };
}

const inFlight = new Set<FunnelStep>();

function sentSteps(): FunnelStep[] {
  try {
    return JSON.parse(read(SENT_KEY) ?? "[]") as FunnelStep[];
  } catch {
    return [];
  }
}

/** Counts a step on the server, once per browser. */
export function funnelStep(step: FunnelStep) {
  if (!isBrowser() || inFlight.has(step) || sentSteps().includes(step)) return;
  inFlight.add(step);
  void apiFetch("/api/funnel", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ step, funnel: funnelSession() }),
    keepalive: true,
  })
    .then((response) => {
      if (response.ok) write(SENT_KEY, JSON.stringify([...new Set([...sentSteps(), step])]));
    })
    .catch(() => undefined)
    .finally(() => inFlight.delete(step));
}
