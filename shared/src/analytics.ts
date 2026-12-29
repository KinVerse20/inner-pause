// The events Inner Pause counts about itself (first-party analytics, stored
// on our own server: backend/src/events-store.ts), shared so the app sends
// only these and the server keeps only these. Names say what happened in the
// funnel, never what anyone felt, wrote or said. Which of them may also go
// to Meta is decided separately, and narrowly (META_EVENT_MAP).

export const ANALYTICS_EVENTS = [
  // Acquisition
  "landing_view", // a public page (/welcome, /install) was opened
  "landing_engaged", // scrolled half the landing page, or used its feeling picker
  "landing_cta", // tapped a main button (from)
  "explore_clicked", // "See how it helps"
  // Sign up and in
  "sign_up_started", // the sign up form was opened (from)
  "sign_up", // created an account (method, with_phone)
  "email_verified", // entered the code from the email (before the free Pause)
  "login", // signed in (method)
  // The free Pause
  "trial_started", // older accounts: confirmed their 3 free days
  "free_pause_started", // the free Pause began
  "free_pause_completed", // the free Pause reached its check in (it's used)
  "guest_pause_started", // signed out: the guest Calm Pause played 10 seconds
  "guest_pause_completed", // signed out: the guest Pause reached its check in (variant)
  "guest_pause_progress", // signed out: the guest Pause got to 25, 50 or 75% (variant, progress)
  "first_pause_done_viewed", // the screen after the free Pause
  // Using the app (kinds and counts only)
  "pause_started",
  "pause_completed",
  "app_open", // the app was opened (standalone or browser)
  // Install
  "install_prompt_shown",
  "install_clicked",
  "install_completed",
  // The Pass
  "trial_ended_gate",
  "pass_viewed",
  "pass_offer_clicked",
  "checkout_opened",
  "checkout_failed",
  "checkout_cancelled",
  "purchase",
  "refund_requested", // asked for a refund (reason)
  "refund_decided", // an admin refunded or declined it (status)
  // Notifications
  "notification_permission", // granted / denied / default
  "notifications_enabled", // the main switch turned on in Settings → Notifications
  "daily_calm_on", // said yes to one calm line a day (first check-in ask)
  "routine_on", // set a daily routine's reminder (kind: morning, afternoon or evening)
  "notification_opened", // a reminder was tapped
  "notification_sent", // server: the push service accepted a reminder (kind)
  "notification_failed", // server: a reminder couldn't be sent (reason: gone / failed)
  // Invite links
  "invite_claimed", // server: an account took a place on an invite link (code, days)
] as const;

export type AnalyticsEventName = (typeof ANALYTICS_EVENTS)[number];

export const isAnalyticsEvent = (value: unknown): value is AnalyticsEventName =>
  typeof value === "string" && (ANALYTICS_EVENTS as readonly string[]).includes(value);

/** The only properties an event may carry: short labels and numbers, never free text. */
export const ANALYTICS_PROPS = ["from", "method", "kind", "centres", "card", "value", "with_phone", "state", "standalone", "reason", "variant", "progress"] as const;

/**
 * What may go to Meta (Pixel in the browser, Conversions API from the
 * server), as Meta standard events. Only the acquisition and purchase steps:
 * nothing about Pauses, feelings, Moments, Practice or reminders. The admin
 * can switch each off (Admin → Advertising).
 */
export const META_EVENT_MAP = {
  PageView: "landing_view",
  CompleteRegistration: "sign_up",
  ViewContent: "pass_viewed",
  InitiateCheckout: "checkout_opened",
  Purchase: "purchase",
} as const satisfies Record<string, AnalyticsEventName>;

export type MetaEventName = keyof typeof META_EVENT_MAP;
export const META_EVENTS = Object.keys(META_EVENT_MAP) as MetaEventName[];

/** Public pages where Meta's Pixel may load: never inside the app, where a page's address itself says what someone is doing. */
export const META_PIXEL_PAGES = ["/welcome", "/install", "/start", "/auth", "/profile/pass"] as const;
