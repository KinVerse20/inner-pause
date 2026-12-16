import { PASS_LIST_PRICE_INR, PASS_PRICE_INR } from "@inner-pause/shared";

import { getSetting, saveSetting } from "./settings-store";

// The Pass price, set by the admin (Admin → Pricing), with shared/src/brand.ts
// as the starting value. The MRP is shown struck out while the price is lower.
// Orders, the offer the app shows and the reminder emails all read this.

export interface PassPrice {
  /** What's charged, in rupees. */
  priceInr: number;
  /** The regular price (MRP), in rupees. */
  listPriceInr: number;
}

export const DEFAULT_PASS_PRICE: PassPrice = { priceInr: PASS_PRICE_INR, listPriceInr: PASS_LIST_PRICE_INR };
/** Razorpay's smallest order is ₹1; a ceiling stops a slipped zero. */
export const MAX_PRICE_INR = 100000;

let cached: { value: PassPrice; at: number } | null = null;
const CACHE_MS = 15_000;

export async function passPrice(): Promise<PassPrice> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value;
  const saved = await getSetting<PassPrice>("pass-price").catch(() => null);
  const value = saved && checkPassPrice(saved).ok ? { priceInr: saved.priceInr, listPriceInr: saved.listPriceInr } : DEFAULT_PASS_PRICE;
  cached = { value, at: Date.now() };
  return value;
}

/** Whole rupees, at least ₹1, and never more than the MRP. */
export function checkPassPrice(input: unknown): { ok: true; value: PassPrice } | { ok: false; error: string } {
  const body = (input ?? {}) as Record<string, unknown>;
  const price = body.priceInr;
  const list = body.listPriceInr;
  const whole = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MAX_PRICE_INR;
  if (!whole(price)) return { ok: false, error: `The price is whole rupees, from ₹1 to ₹${MAX_PRICE_INR.toLocaleString("en-IN")}.` };
  if (!whole(list)) return { ok: false, error: `The MRP is whole rupees, from ₹1 to ₹${MAX_PRICE_INR.toLocaleString("en-IN")}.` };
  if (price > list) return { ok: false, error: "The price can't be more than the MRP." };
  return { ok: true, value: { priceInr: price, listPriceInr: list } };
}

export async function savePassPrice(value: PassPrice, by?: string) {
  await saveSetting("pass-price", value, by);
  cached = { value, at: Date.now() };
}
