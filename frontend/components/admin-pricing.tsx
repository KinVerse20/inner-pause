"use client";

import { useEffect, useState } from "react";

import { apiFetch } from "@/lib/api";
import { rememberPassPrice } from "@/lib/pass-price";

// Admin → Pricing (backend/src/routes/admin.ts /pricing): the Pass's MRP,
// shown struck out, and the price charged. A change shows everywhere in the
// app and is what the next order charges; Passes already bought keep their
// end date.

interface Pricing {
  priceInr: number;
  listPriceInr: number;
  defaults: { priceInr: number; listPriceInr: number };
}

const rupees = (value: number) => `₹${value.toLocaleString("en-IN")}`;

export function AdminPricing() {
  const [saved, setSaved] = useState<Pricing | null>(null);
  const [price, setPrice] = useState("");
  const [mrp, setMrp] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const adopt = (next: Pricing) => {
    setSaved(next);
    setPrice(String(next.priceInr));
    setMrp(String(next.listPriceInr));
    rememberPassPrice(next);
  };

  useEffect(() => {
    apiFetch("/api/admin/pricing", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error())))
      .then(adopt)
      .catch(() => setNotice({ ok: false, text: "Couldn't load the pricing." }));
  }, []);

  const priceValue = Number(price);
  const mrpValue = Number(mrp);
  const valid = Number.isInteger(priceValue) && Number.isInteger(mrpValue) && priceValue >= 1 && mrpValue >= 1 && priceValue <= mrpValue;
  const changed = saved !== null && (priceValue !== saved.priceInr || mrpValue !== saved.listPriceInr);
  const off = valid && priceValue < mrpValue ? Math.round((1 - priceValue / mrpValue) * 100) : 0;

  const save = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const response = await apiFetch("/api/admin/pricing", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ priceInr: priceValue, listPriceInr: mrpValue }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Couldn't save the pricing.");
      adopt(body as Pricing);
      setNotice({ ok: true, text: "Saved. The app and the next payment use the new price." });
    } catch (error) {
      setNotice({ ok: false, text: error instanceof Error ? error.message : "Couldn't save the pricing." });
    } finally {
      setBusy(false);
    }
  };

  const field = (label: string, help: string, value: string, onChange: (value: string) => void, id: string) => (
    <label htmlFor={id} className="block">
      <span className="block text-[0.9rem] font-medium">{label}</span>
      <span className="block text-[0.78rem]" style={{ color: "var(--ds-text-secondary)" }}>
        {help}
      </span>
      <input
        id={id}
        inputMode="numeric"
        disabled={!saved}
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/[^\d]/g, ""))}
        className="ds-field mt-2 w-full"
      />
    </label>
  );

  return (
    <section aria-label="Pricing" className="space-y-4">
      <div className="ds-card space-y-4 px-4 py-4">
        <div>
          <h2 className="ds-h3">The Pass price</h2>
          <p className="mt-1 text-[0.85rem]" style={{ color: "var(--ds-text-secondary)" }}>
            One payment for a year. While the price is below the MRP, the MRP shows struck out next to it.
          </p>
        </div>
        {field("MRP", "The regular price, shown struck out", mrp, setMrp, "pricing-mrp")}
        {field("Price", "What people pay. Not more than the MRP", price, setPrice, "pricing-price")}

        <div className="rounded-[var(--ds-radius-sm)] px-3 py-3" style={{ background: "var(--ds-surface)" }}>
          <p className="text-[0.78rem]" style={{ color: "var(--ds-text-muted)" }}>
            How it shows
          </p>
          <p className="mt-1 text-base">
            {valid ? (
              <>
                {priceValue < mrpValue ? (
                  <s className="mr-2" style={{ color: "var(--ds-text-muted)" }}>
                    {rupees(mrpValue)}
                  </s>
                ) : null}
                <span className="font-semibold">{rupees(priceValue)}</span> a year{off ? ` · ${off}% off` : ""}
              </>
            ) : (
              <span style={{ color: "var(--ds-error)" }}>Whole rupees, at least ₹1, and the price not more than the MRP.</span>
            )}
          </p>
        </div>

        {notice ? (
          <p role="status" className="text-[0.85rem]" style={{ color: notice.ok ? "var(--ds-success)" : "var(--ds-error)" }}>
            {notice.text}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={save} disabled={!valid || !changed || busy} className="ds-filled ds-tap min-h-11 px-6 disabled:opacity-50">
            {busy ? "Saving" : "Save pricing"}
          </button>
          {saved && (saved.defaults.priceInr !== priceValue || saved.defaults.listPriceInr !== mrpValue) ? (
            <button
              type="button"
              onClick={() => {
                setPrice(String(saved.defaults.priceInr));
                setMrp(String(saved.defaults.listPriceInr));
              }}
              className="ds-tap min-h-11 rounded-full px-4 text-[0.85rem] font-semibold"
              style={{ color: "var(--ds-accent)" }}
            >
              Back to {rupees(saved.defaults.priceInr)} / {rupees(saved.defaults.listPriceInr)}
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
