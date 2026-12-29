// Landing page versions for the ads (Utkarsh, 29 Dec 2026): one landing
// page, its hero picked by the ad's utm_content. Each plays its own Pause,
// free and without an account, at the frequency the hero names. Any other
// visit gets the usual hero and the Calm Pause (639 Hz).
//
// The code (v_a1, v_b1) goes with the guest Pause's events, ours and Meta's,
// so the ads can be compared. Nothing else about the visit.

export type LandingVariantCode = "v_a1" | "v_b1";

export interface LandingVariant {
  code: LandingVariantCode;
  /** The ad's utm_content. */
  utmContent: string;
  /** The Home card the Pause is made from (its chakra sets the Hz). */
  cardId: "reset" | "release";
  headline: string;
  subcopy: string;
  cta: string;
}

export const LANDING_VARIANTS: LandingVariant[] = [
  {
    code: "v_a1",
    utmContent: "a1_curled_toes_396",
    cardId: "reset",
    headline: "In bed, toes still curled?",
    subcopy: "Your day ended. Your body is still holding on. Hear 396 Hz, linked to the root centre and feeling steady, then check your toes again.",
    cta: "Play 396 Hz free",
  },
  {
    code: "v_b1",
    utmContent: "b1_clenched_jaw_417",
    cardId: "release",
    headline: "Jaw still clenched after work?",
    subcopy: "Your day ended. Your jaw did not get the message. Hear 417 Hz, linked to the sacral centre and letting go, then check your jaw again.",
    cta: "Play 417 Hz free",
  },
];

/** The version for a landing page address (its utm_content), or null for the usual one. */
export function variantFromSearch(search: string): LandingVariant | null {
  const content = new URLSearchParams(search).get("utm_content")?.trim().toLowerCase() ?? "";
  return LANDING_VARIANTS.find((variant) => variant.utmContent === content) ?? null;
}

export function variantByCode(code: string | null | undefined): LandingVariant | null {
  return LANDING_VARIANTS.find((variant) => variant.code === code) ?? null;
}
