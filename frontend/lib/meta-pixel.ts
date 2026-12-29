// Meta Pixel (Utkarsh's ads brief, 28 Dec 2026): the base code sits in the
// <head> of every page (app/layout.tsx) and sends a PageView; route changes
// in the app send one more PageView each (lib/analytics.ts trackPageView).
// Only these events, sent by hand, never automatically:
//
//   ViewContent           the landing page (/welcome)
//   Lead                  the guest Calm Pause starts playing
//   GuestCalmComplete     the guest Pause reaches its end
//   GuestPauseProgress    the guest Pause got to 25, 50 or 75%
//   CompleteRegistration  sign up succeeded
//   InitiateCheckout      Razorpay opened
//   Purchase              payment succeeded (value in INR)
//
// No parameters about feelings, the journal, health or who someone is: the
// only ones ever sent are value and currency, on checkout and purchase, and
// on the guest Pause the landing page's version code (v_a1, v_b1) and its
// progress (25, 50, 75).
// autoConfig is off (no automatic button or form events) and
// disablePushState is on (no automatic page views from the address bar).
// The Pixel id is public (it's in every page Meta measures), not a secret.
// Someone who switched "Let Meta measure our ads" off doesn't load it.

export const META_PIXEL_ID = (process.env.NEXT_PUBLIC_META_PIXEL_ID || "2239048260153721").trim();

export type PixelEvent = "ViewContent" | "Lead" | "GuestCalmComplete" | "GuestPauseProgress" | "CompleteRegistration" | "InitiateCheckout" | "Purchase";

/** The only other parameters ever sent: the landing page's version code and how far the guest Pause got. */
export interface PixelParams {
  variant?: string;
  progress?: number;
}

const VARIANT = /^v_[a-z0-9]{1,8}$/;
const PROGRESS = [25, 50, 75];

function safeParams(params: PixelParams | undefined) {
  const out: Record<string, string | number> = {};
  if (params?.variant && VARIANT.test(params.variant)) out.variant = params.variant;
  if (typeof params?.progress === "number" && PROGRESS.includes(params.progress)) out.progress = params.progress;
  return out;
}

/** Meta's standard events; anything else goes as a custom event. */
const STANDARD = new Set<PixelEvent>(["ViewContent", "Lead", "CompleteRegistration", "InitiateCheckout", "Purchase"]);

/** Where lib/analytics.ts keeps the visitor's answer about measuring ads. */
const CONSENT_KEY = "inner-pause:consent";

/**
 * The base code, for the page head. Skipped only for someone who said no to
 * measuring ads (You → Data & Privacy), so that choice is kept.
 */
export const META_PIXEL_BASE_CODE = `(function(){try{var c=JSON.parse(localStorage.getItem('${CONSENT_KEY}')||'null');if(c&&c.marketing===false)return}catch(e){}!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.disablePushState=!0;n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('set','autoConfig',false,'${META_PIXEL_ID}');fbq('init','${META_PIXEL_ID}');fbq('track','PageView')})();`;

type Fbq = (...args: unknown[]) => void;

function fbq(): Fbq | null {
  if (typeof window === "undefined") return null;
  const value = (window as unknown as { fbq?: Fbq }).fbq;
  return typeof value === "function" ? value : null;
}

/** One of the events. `value` (rupees) only for checkout and purchase; variant and progress for the guest Pause. */
export function pixelEvent(name: PixelEvent, options: { value?: number; eventId?: string; params?: PixelParams } = {}) {
  const send = fbq();
  if (!send) return;
  const money = (name === "InitiateCheckout" || name === "Purchase") && typeof options.value === "number" ? { value: options.value, currency: "INR" } : {};
  try {
    send(STANDARD.has(name) ? "track" : "trackCustom", name, { ...safeParams(options.params), ...money }, options.eventId ? { eventID: options.eventId } : undefined);
  } catch {}
}

let firstView = true;

/** A route change in the app. The first load's PageView came from the base code. */
export function pixelPageView() {
  if (firstView) {
    firstView = false;
    return;
  }
  const send = fbq();
  if (!send) return;
  try {
    send("track", "PageView");
  } catch {}
}
