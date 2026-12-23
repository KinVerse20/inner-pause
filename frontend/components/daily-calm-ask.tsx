"use client";

import { useEffect, useState } from "react";

import { getAccount } from "@/lib/account-store";
import { changeNotificationSettings, enableNotifications, pushSupport, readPushStatus } from "@/lib/programme-notifications";
import { track } from "@/lib/analytics";

// Daily calm (Concern 1, 23 Dec 2026): asked once, softly, on a check-in
// after a Pause, never before the first one. Yes turns on one calm line a
// day (You → Notifications → Daily calm); Not now never asks again.
const ASKED_KEY = "inner-pause:daily-calm-asked";

function alreadyAsked() {
  try {
    return localStorage.getItem(ASKED_KEY) === "1";
  } catch {
    return true;
  }
}

function markAsked() {
  try {
    localStorage.setItem(ASKED_KEY, "1");
  } catch {
    // Private mode: it may ask again, which is fine.
  }
}

export function DailyCalmAsk() {
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!getAccount() || alreadyAsked()) return;
    const support = pushSupport();
    if (support !== "ok" && support !== "ios-needs-install") return;
    if (support === "ok" && Notification.permission === "denied") return;
    let cancelled = false;
    const decide = async () => {
      // Already on (turned on in Settings): nothing to ask.
      if (support === "ok" && Notification.permission === "granted") {
        const status = await readPushStatus();
        if (status.device?.enabled && status.device.kinds.gentle) return;
      }
      if (!cancelled) setShow(true);
    };
    void decide();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!show) return null;

  const yes = async () => {
    setBusy(true);
    markAsked();
    const enabled = await enableNotifications();
    if (!enabled.ok) {
      setMessage(enabled.message);
      setBusy(false);
      return;
    }
    const saved = await changeNotificationSettings({ kinds: { gentle: true } });
    track("daily_calm_on");
    setMessage(saved.ok ? "Done. One calm line a day. Change the time in Settings → Notifications." : saved.message);
    setBusy(false);
  };

  const notNow = () => {
    markAsked();
    setShow(false);
  };

  return (
    <div
      className="ds-settle w-full rounded-[var(--ds-radius-md)] px-4 py-3 text-left"
      style={{ background: "rgba(248,250,252,0.06)", boxShadow: "inset 0 0 0 1px rgba(248,250,252,0.12)" }}
      data-testid="daily-calm-ask"
    >
      {message ? (
        <p className="text-[0.86rem] leading-5" role="status" style={{ color: "var(--ds-on-navy)" }}>
          {message}
        </p>
      ) : (
        <>
          <p className="text-[0.92rem] font-medium" style={{ color: "var(--ds-on-navy)" }}>
            Want one calm line a day?
          </p>
          <p className="mt-0.5 text-[0.78rem] leading-5" style={{ color: "var(--ds-on-navy-muted)" }}>
            A short note to breathe, rest your eyes or drink water. Nothing to tap.
          </p>
          <div className="mt-2.5 flex gap-2">
            <button
              type="button"
              onClick={yes}
              disabled={busy}
              className="ds-tap inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold"
              style={{ background: "rgba(196,181,253,0.18)", color: "#DDD6FE", boxShadow: "inset 0 0 0 1px rgba(196,181,253,0.32)" }}
            >
              {busy ? "Turning on…" : "Yes, please"}
            </button>
            <button
              type="button"
              onClick={notNow}
              disabled={busy}
              className="ds-tap inline-flex min-h-11 items-center rounded-full px-4 text-sm font-medium"
              style={{ color: "var(--ds-on-navy-muted)" }}
            >
              Not now
            </button>
          </div>
        </>
      )}
    </div>
  );
}
