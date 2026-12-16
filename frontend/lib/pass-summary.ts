"use client";

import { knownPassPrice } from "@/lib/pass-price";

import { getPassExpiresAt, getPassState, getTrial, hasLifetimePass, trialDaysLeft, trialOpen } from "@/lib/entitlements";

// One way of saying where someone stands with the Pass, for the You card,
// the Pass page and the player: the same words everywhere.

const DAY_MS = 24 * 60 * 60 * 1000;
/** From this many days before the end, the Pass reads as ending soon. */
export const ENDING_SOON_DAYS = 7;

export type PassStanding = "lifetime" | "active" | "ending" | "expired" | "trial" | "trial-used";

export interface PassSummary {
  standing: PassStanding;
  /** A short tag: "Active", "Trial". */
  label: string;
  /** One line under the title. */
  line: string;
  /** When the Pass ends or ended; null for lifetime or never bought. */
  endsAt: Date | null;
  /** Free days left (counting today) once started; null before the first Pause; 0 when over. */
  trialDaysLeft: number | null;
  trialDays: number;
  /** When the free days end, once started. */
  trialEndsAt: Date | null;
  /** "pause": one free Pause (accounts since 14 Dec); "days": the older free days. */
  trialKind: "pause" | "days";
}

export const formatPassDate = (date: Date) => date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export const rupees = (amount: number) => `₹${amount.toLocaleString("en-IN")}`;

export function getPassSummary(now = Date.now()): PassSummary {
  const state = getPassState();
  const expiresAt = getPassExpiresAt();
  const endsAt = expiresAt ? new Date(expiresAt) : null;
  const trial = getTrial();
  const daysLeft = trialDaysLeft(now);
  const base = { endsAt, trialDaysLeft: daysLeft, trialDays: trial.days, trialEndsAt: trial.endsAt ? new Date(trial.endsAt) : null, trialKind: trial.kind };
  const price = `${rupees(knownPassPrice().priceInr)} a year`;

  if (state === "active" && hasLifetimePass()) return { ...base, standing: "lifetime", label: "For life", line: "Yours for life. Thank you." };
  if (state === "active" && endsAt) {
    const ending = endsAt.getTime() - now <= ENDING_SOON_DAYS * DAY_MS;
    return ending
      ? { ...base, standing: "ending", label: "Ends soon", line: `Ends on ${formatPassDate(endsAt)}. Renew to keep going.` }
      : { ...base, standing: "active", label: "Active", line: `Yours until ${formatPassDate(endsAt)}` };
  }
  if (state === "active") return { ...base, standing: "active", label: "Active", line: "Thank you." };
  if (state === "expired") {
    return { ...base, standing: "expired", label: "Ended", line: endsAt ? `Ended on ${formatPassDate(endsAt)} · renew for ${price}` : `Renew for ${price}` };
  }
  if (trial.kind === "pause") {
    if (!trialOpen(now)) return { ...base, standing: "trial-used", label: "Free Pause used", line: `Keep going with the Pass · ${price}` };
    return trial.startedAt
      ? { ...base, standing: "trial", label: "Free Pause", line: `Finish your free Pause · then ${price}` }
      : { ...base, standing: "trial", label: "Free Pause", line: `Your first Pause is free · then ${price}` };
  }
  if (daysLeft === null) {
    return { ...base, standing: "trial", label: "Free trial", line: `${trial.days} free days start with your first Pause · then ${price}` };
  }
  if (daysLeft > 0) {
    return { ...base, standing: "trial", label: "Free trial", line: `${trialDaysLine(daysLeft)} · then ${price}` };
  }
  return { ...base, standing: "trial-used", label: "Trial over", line: `Keep going with the Pass · ${price}` };
}

/** "Last day of your free trial", "2 free days left". */
export function trialDaysLine(daysLeft: number) {
  return daysLeft <= 1 ? "Last day of your free trial" : `${daysLeft} free days left`;
}

/** "Fri 12 Dec, 6:30 pm": when the free days end. */
export const formatTrialEnd = (date: Date) =>
  date.toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
