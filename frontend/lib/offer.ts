// The one offer, said the same way on every screen: the landing page, sign
// up, the Pass gates and the Pass screen (founder, 23 Dec 2026; one wording
// everywhere, 25 Dec 2026). Signed out, a 5-minute Calm Pause; an account,
// any 2 more free (3 in all); then the Pass, paid once a year. Keep these in
// step with lib/trial.ts, the Pass price and app/refund-policy.

import { rupees } from "@/lib/pass-summary";

/** Days for a full refund: the promise app/refund-policy makes. */
export const REFUND_DAYS = 14;

/** Signed out: the whole free offer in one line. */
export const OFFER_LINE = "Try a 5-minute Calm Pause free now. Sign up for any 2 more, free. No card needed.";
/** After signing up, for screens that already have an account. */
export const ACCOUNT_OFFER = "Any 2 Pauses are free. No card needed.";
/** For sign up and other places that ask for an account. */
export const SIGNUP_OFFER = "Sign up for any 2 Pauses, free. No card needed.";
/** Signed out, once the free Calm Pause has played. */
export const GUEST_USED_OFFER = "You’ve heard your free Calm Pause. Sign up for any 2 more, free. No card needed.";
/** Once the 2 free Pauses are used. */
export const FREE_USED = "You’ve had your 2 free Pauses.";
/** What sits beside every price: nothing renews, and the refund. */
export const PASS_PROMISE = `You pay once. It does not renew on its own. Full refund within ${REFUND_DAYS} days.`;

/** "Then the Pass: ₹1,000 for a year (launch price, usually ₹2,000)." */
export function passPriceLine(offer: { priceInr: number; listPriceInr: number }) {
  const launch = offer.priceInr < offer.listPriceInr ? ` (launch price, usually ${rupees(offer.listPriceInr)})` : "";
  return `Then the Pass: ${rupees(offer.priceInr)} for a year${launch}.`;
}
