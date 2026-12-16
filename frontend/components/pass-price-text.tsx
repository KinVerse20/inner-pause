"use client";

import { usePassOffer } from "@/lib/pass-client";

/** The Pass price as the server has it now (Admin → Pricing), for pages that are otherwise static. */
export function PassPriceText({ list = false }: { list?: boolean }) {
  const offer = usePassOffer();
  return <>{`₹${(list ? offer.listPriceInr : offer.priceInr).toLocaleString("en-IN")}`}</>;
}

/** "(a launch offer; the regular price is ₹2,000)" while the price is below the MRP. */
export function PassOfferNote() {
  const offer = usePassOffer();
  return offer.priceInr < offer.listPriceInr ? <> (a launch offer; the regular price is ₹{offer.listPriceInr.toLocaleString("en-IN")})</> : null;
}
