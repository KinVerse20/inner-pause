"use client";

import { useCallback, useEffect, useState } from "react";

import { apiFetch } from "@/lib/api";
import { formatPassDate, rupees } from "@/lib/pass-summary";

// Admin → Refunds (backend/src/refund-store.ts): each request with its
// reason and the user's words. Refund pays it back in full through
// Razorpay and ends their Pass; Decline needs a reason the user is emailed.

interface RefundRequest {
  id: string;
  status: "pending" | "refunded" | "declined";
  reasonLabel: string;
  details: string;
  amount: number;
  paidAt: string;
  createdAt: string;
  decidedAt: string | null;
  note: string | null;
  userName: string;
  userEmail: string;
  paymentId: string;
  decidedBy: string | null;
}

const STATUS_LABEL = { pending: "Waiting", refunded: "Refunded", declined: "Declined" } as const;

export function AdminRefunds() {
  const [requests, setRequests] = useState<RefundRequest[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [declining, setDeclining] = useState<string | null>(null);
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    setError(null);
    try {
      const response = await apiFetch("/api/admin/refunds", { cache: "no-store" });
      if (!response.ok) throw new Error();
      setRequests(((await response.json()) as { requests: RefundRequest[] }).requests);
    } catch {
      setError("Couldn't load the requests. Try again.");
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const act = async (request: RefundRequest, action: "refund" | "decline") => {
    if (action === "refund" && !window.confirm(`Refund ${rupees(request.amount / 100)} to ${request.userName || request.userEmail}? Their Pass ends now.`)) return;
    setBusyId(request.id);
    setNotice(null);
    try {
      const response = await apiFetch(`/api/admin/refunds/${request.id}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "decline" ? { note: note.trim() } : {}),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string; message?: string };
      setNotice(response.ok ? (body.message ?? "Done.") : (body.error ?? "That didn't work. Try again."));
      if (response.ok) {
        setDeclining(null);
        setNote("");
        await load();
      }
    } catch {
      setNotice("You seem to be offline. Try again.");
    } finally {
      setBusyId(null);
    }
  };

  if (error) return <p role="alert" style={{ color: "var(--ds-error)" }}>{error}</p>;
  if (!requests) return <p style={{ color: "var(--ds-text-muted)" }}>Loading…</p>;

  return (
    <div className="space-y-3">
      {notice ? (
        <p role="status" className="ds-card px-4 py-3 text-[0.9rem]">
          {notice}
        </p>
      ) : null}
      {requests.length === 0 ? <p style={{ color: "var(--ds-text-secondary)" }}>No refund requests yet.</p> : null}
      {requests.map((request) => (
        <article key={request.id} className="ds-card space-y-2 px-4 py-4" aria-label={`Refund request from ${request.userName || request.userEmail}`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold">{request.userName || "No name"}</p>
              <p className="truncate text-[0.85rem]" style={{ color: "var(--ds-text-secondary)" }}>
                {request.userEmail}
              </p>
            </div>
            <span className="shrink-0 rounded-full px-2.5 py-1 text-[0.75rem] font-semibold" style={{ background: "var(--ds-surface-raised)" }}>
              {STATUS_LABEL[request.status]}
            </span>
          </div>
          <p className="text-[0.9rem]">
            <strong>{rupees(request.amount / 100)}</strong>, paid {formatPassDate(new Date(request.paidAt))}. Asked {formatPassDate(new Date(request.createdAt))}.
          </p>
          <p className="text-[0.9rem]">
            <strong>Reason:</strong> {request.reasonLabel}
          </p>
          {request.details ? <p className="whitespace-pre-wrap text-[0.9rem]" style={{ color: "var(--ds-text-secondary)" }}>“{request.details}”</p> : null}
          {request.status !== "pending" ? (
            <p className="text-[0.8rem]" style={{ color: "var(--ds-text-muted)" }}>
              {STATUS_LABEL[request.status]} {request.decidedAt ? formatPassDate(new Date(request.decidedAt)) : ""}
              {request.decidedBy ? ` by ${request.decidedBy}` : ""}
              {request.note ? `: ${request.note}` : ""}
            </p>
          ) : declining === request.id ? (
            <div className="space-y-2">
              <label className="block text-[0.85rem] font-semibold">
                Reason (they&apos;ll see this)
                <textarea
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  rows={3}
                  maxLength={500}
                  className="mt-1 w-full rounded-[var(--ds-radius-md)] px-3 py-2 text-[0.9rem] font-normal"
                  style={{ background: "var(--ds-surface-raised)", color: "var(--ds-text)", border: "1px solid var(--ds-border)" }}
                />
              </label>
              <div className="flex gap-2">
                <button type="button" disabled={busyId === request.id || !note.trim()} onClick={() => void act(request, "decline")} className="ds-filled ds-tap flex-1 disabled:opacity-55">
                  Decline and email them
                </button>
                <button type="button" onClick={() => setDeclining(null)} className="ds-tap min-h-11 px-3 text-[0.9rem] font-semibold">
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2 pt-1">
              <button type="button" disabled={busyId === request.id} onClick={() => void act(request, "refund")} className="ds-filled ds-tap flex-1 disabled:opacity-55">
                {busyId === request.id ? "Refunding" : `Refund ${rupees(request.amount / 100)}`}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDeclining(request.id);
                  setNote("");
                }}
                className="ds-tap min-h-11 rounded-full px-4 text-[0.9rem] font-semibold"
                style={{ background: "var(--ds-surface-raised)" }}
              >
                Decline
              </button>
            </div>
          )}
        </article>
      ))}
    </div>
  );
}
