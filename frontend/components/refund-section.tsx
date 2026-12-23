"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { apiFetch } from "@/lib/api";
import { haptic } from "@/lib/haptics";
import { formatPassDate, rupees } from "@/lib/pass-summary";

// You → Pass: a full refund within 14 days of paying (founder, 23 Dec 2026).
// "Ask for a refund" opens a short form: a reason and, if they like, their
// own words. It goes to the team (who it goes to isn't shown), and they get
// an email at each step (backend/src/refund-store.ts).

interface RefundInfo {
  days: number;
  reasons: Array<{ id: string; label: string }>;
  payment: { amount: number; paidAt: string; withinWindow: boolean } | null;
  eligible: boolean;
  request: { status: "pending" | "refunded" | "declined"; reasonLabel: string; createdAt: string; decidedAt: string | null; note: string | null; amount: number } | null;
}

export function RefundSection() {
  const [info, setInfo] = useState<RefundInfo | null>(null);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = () =>
    apiFetch("/api/pass/refund")
      .then((response) => (response.ok ? (response.json() as Promise<RefundInfo>) : null))
      .then(setInfo)
      .catch(() => setInfo(null));

  useEffect(() => {
    void load();
  }, []);

  if (!info?.payment) return null;
  const { request } = info;

  const submit = async () => {
    if (!reason) {
      setError("Choose a reason.");
      return;
    }
    if (reason === "other" && details.trim().length < 3) {
      setError("Tell us a little more.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await apiFetch("/api/pass/refund", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason, details: details.trim() }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(body.error ?? "That didn't go through. Please try again.");
        return;
      }
      haptic("success");
      setOpen(false);
      await load();
    } catch {
      setError("You seem to be offline. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="refund-title" className="ds-card px-5 py-4">
      <h2 id="refund-title" className="ds-h3">
        Refund
      </h2>
      {request ? (
        <p role="status" className="mt-1.5 text-[0.88rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
          {request.status === "pending"
            ? `You asked for a refund of ${rupees(request.amount / 100)} on ${formatPassDate(new Date(request.createdAt))}. We'll email you within 2 working days.`
            : request.status === "refunded"
              ? `We refunded ${rupees(request.amount / 100)} on ${formatPassDate(new Date(request.decidedAt ?? request.createdAt))}. It usually reaches you within 5 to 7 working days.`
              : `We couldn't refund this payment.${request.note ? ` ${request.note}` : ""}`}
        </p>
      ) : info.eligible ? (
        <>
          <p className="mt-1.5 text-[0.88rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
            Not for you? You can have a full refund within {info.days} days of paying.{" "}
            <Link href="/refund-policy" className="underline underline-offset-2">
              Refund policy
            </Link>
          </p>
          {open ? (
            <div className="mt-4 space-y-3">
              <fieldset>
                <legend className="text-[0.9rem] font-semibold">Why are you asking for a refund?</legend>
                <div className="mt-2 space-y-1.5">
                  {info.reasons.map((item) => (
                    <label key={item.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[var(--ds-radius-md)] px-3" style={{ background: "var(--ds-surface-raised)" }}>
                      <input type="radio" name="refund-reason" value={item.id} checked={reason === item.id} onChange={() => setReason(item.id)} className="h-4 w-4" style={{ accentColor: "var(--ds-accent)" }} />
                      <span className="text-[0.9rem]">{item.label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="block">
                <span className="text-[0.9rem] font-semibold">Tell us more {reason === "other" ? "" : "(if you like)"}</span>
                <textarea
                  value={details}
                  onChange={(event) => setDetails(event.target.value)}
                  rows={3}
                  maxLength={1000}
                  placeholder="What could we do better?"
                  className="mt-1.5 w-full resize-none rounded-[var(--ds-radius-md)] px-4 py-3 text-[0.95rem] leading-6 outline-none"
                  style={{ background: "var(--ds-surface-raised)", color: "var(--ds-text)", border: "1px solid var(--ds-border)" }}
                />
              </label>
              {error ? (
                <p role="alert" className="text-[0.85rem]" style={{ color: "var(--ds-error)" }}>
                  {error}
                </p>
              ) : null}
              <div className="flex gap-2">
                <button type="button" onClick={() => void submit()} disabled={busy} className="ds-filled ds-tap flex-1 disabled:opacity-55">
                  {busy ? "Sending" : "Send request"}
                </button>
                <button type="button" onClick={() => setOpen(false)} className="ds-tap min-h-11 rounded-full px-4 text-[0.9rem] font-semibold" style={{ color: "var(--ds-text-secondary)" }}>
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                haptic("tap");
                setOpen(true);
              }}
              className="ds-tap mt-3 min-h-11 rounded-full px-4 text-[0.9rem] font-semibold"
              style={{ background: "var(--ds-surface-raised)", color: "var(--ds-accent)" }}
            >
              Ask for a refund
            </button>
          )}
        </>
      ) : (
        <p className="mt-1.5 text-[0.88rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
          Refunds are for {info.days} days after paying. If something went wrong, write to us from{" "}
          <Link href="/refund-policy" className="underline underline-offset-2">
            the refund policy
          </Link>
          .
        </p>
      )}
    </section>
  );
}
