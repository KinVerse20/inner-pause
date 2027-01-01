// The ad funnel, counted on our own server (backend/src/funnel-store.ts, 1
// Jan 2027): twelve steps from the landing page to a verified payment. Each
// record is only the step, when, the landing version (v_a1 / v_b1 /
// v_generic, from utm_content) and a random session id the browser keeps for
// this alone. Never a feeling, a health detail, an email, a phone, a name or
// an account id. Each step counts once per session.

export const FUNNEL_STEPS = [
  "landing_view", // the welcome page opened
  "calm_start", // the guest Pause's sound really started (a failed load isn't counted)
  "progress_25",
  "progress_50",
  "progress_75",
  "completion", // the guest Pause played to its end
  "signup_view", // the sign up form opened
  "registration", // server: an account was created
  "price_view", // the Pass screen (the price and the Pay button) opened
  "checkout_open", // server: a Razorpay order was made and checkout opened
  "payment_failed", // Razorpay said a payment failed
  "purchase", // server: a payment whose signature the server checked
] as const;

export type FunnelStep = (typeof FUNNEL_STEPS)[number];

/** Counted only where the server sees them happen, never taken from the app's /api/funnel. */
export const SERVER_FUNNEL_STEPS: readonly FunnelStep[] = ["registration", "checkout_open", "purchase"];

export const FUNNEL_VARIANTS = ["v_a1", "v_b1", "v_generic"] as const;
export type FunnelVariant = (typeof FUNNEL_VARIANTS)[number];

/** When the A1 and B1 ads went live: where the readout starts by default. */
export const FUNNEL_ADS_LIVE = "2026-12-28";

export const isFunnelStep = (value: unknown): value is FunnelStep => typeof value === "string" && (FUNNEL_STEPS as readonly string[]).includes(value);
export const funnelVariantOf = (value: unknown): FunnelVariant => (typeof value === "string" && (FUNNEL_VARIANTS as readonly string[]).includes(value) ? (value as FunnelVariant) : "v_generic");
/** The browser's random funnel id: 16 to 64 letters, digits, _ or -. */
export const isFunnelSessionId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(value);
