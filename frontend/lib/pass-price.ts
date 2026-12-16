import { PASS_LIST_PRICE_INR, PASS_PRICE_INR } from "@inner-pause/shared";

// The Pass price the server last gave (the admin sets it: Admin → Pricing),
// kept on the device so text that can't wait for the server (the Pass
// summary line) still shows the right amount. The app's own copy
// (shared/src/brand.ts) until the server has answered once.

const STORAGE_KEY = "inner-pause:pass-price";

export interface KnownPassPrice {
  priceInr: number;
  listPriceInr: number;
}

export function knownPassPrice(): KnownPassPrice {
  if (typeof window !== "undefined") {
    try {
      const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null") as KnownPassPrice | null;
      if (saved && Number.isInteger(saved.priceInr) && Number.isInteger(saved.listPriceInr) && saved.priceInr > 0) return saved;
    } catch {}
  }
  return { priceInr: PASS_PRICE_INR, listPriceInr: PASS_LIST_PRICE_INR };
}

export function rememberPassPrice(price: KnownPassPrice) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ priceInr: price.priceInr, listPriceInr: price.listPriceInr }));
  } catch {}
}
