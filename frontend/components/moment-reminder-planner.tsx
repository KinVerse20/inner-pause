"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { IconBell } from "@/components/pause-icons";
import { haptic } from "@/lib/haptics";
import {
  planMomentReminder,
  readPushStatus,
  removeMomentReminder,
  type PlannedMomentReminder,
} from "@/lib/programme-notifications";

// Moments → Coming up: "Remind me before it" (founder's feedback, 15 Dec
// 2026, in place of the Calendar link that never worked). A notification
// comes 15 minutes before, so the Pause is there when it's needed
// (backend/src/push-scheduler.ts). Needs notifications on for this device.

const pad = (n: number) => String(n).padStart(2, "0");
/** The value a datetime-local input takes, in this device's time. */
function localInputValue(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function when(iso: string) {
  return new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

export function MomentReminderPlanner() {
  const [open, setOpen] = useState(false);
  const [planned, setPlanned] = useState<PlannedMomentReminder[]>([]);
  const [notificationsOn, setNotificationsOn] = useState<boolean | null>(null);
  const [at, setAt] = useState("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let live = true;
    void readPushStatus().then((status) => {
      if (!live) return;
      const on = Boolean(status.permission === "granted" && status.subscribed && status.device?.active && status.device.enabled && status.device.kinds.moments);
      setNotificationsOn(on);
      setPlanned(status.device?.plannedMoments ?? []);
    });
    return () => {
      live = false;
    };
  }, []);

  const openPlanner = () => {
    haptic("tap");
    // A sensible start: an hour from now, on the hour.
    const start = new Date(Date.now() + 60 * 60 * 1000);
    start.setMinutes(0, 0, 0);
    setAt(localInputValue(start));
    setMessage(null);
    setOpen(true);
  };

  const save = async () => {
    const date = new Date(at);
    if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) {
      setMessage({ ok: false, text: "Pick a time that's still ahead." });
      return;
    }
    setBusy(true);
    const result = await planMomentReminder(date, label.trim());
    setBusy(false);
    if (!result.ok) {
      setMessage({ ok: false, text: result.message });
      return;
    }
    haptic("success");
    setPlanned((current) => [...current, result.moment].sort((a, b) => a.at.localeCompare(b.at)));
    setMessage({ ok: true, text: `We'll remind you at ${new Date(date.getTime() - 15 * 60 * 1000).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}, 15 minutes before.` });
    setLabel("");
    setOpen(false);
  };

  const remove = async (id: string) => {
    setPlanned((current) => current.filter((item) => item.id !== id));
    await removeMomentReminder(id);
  };

  return (
    <section aria-label="Remind me before it" className="ds-card px-4 py-3.5">
      <div className="flex items-start gap-3">
        <span aria-hidden className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full" style={{ background: "color-mix(in srgb, var(--ds-outcome-focus) 16%, transparent)" }}>
          <IconBell className="h-[18px] w-[18px]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[0.95rem] font-semibold">Is it later?</span>
          <span className="block text-[0.8rem] leading-5" style={{ color: "var(--ds-text-secondary)" }}>
            Tell us when, and we&rsquo;ll send a reminder 15 minutes before, so your Pause is ready.
          </span>
        </span>
      </div>

      {planned.length ? (
        <ul className="mt-3 space-y-1.5">
          {planned.map((item) => (
            <li key={item.id} className="flex items-center gap-2 rounded-[var(--ds-radius-sm)] px-3 py-2 text-[0.85rem]" style={{ background: "var(--ds-bg)" }}>
              <span className="min-w-0 flex-1">
                <span className="font-medium">{item.label || "Your moment"}</span>
                <span style={{ color: "var(--ds-text-secondary)" }}> · {when(item.at)}</span>
              </span>
              <button type="button" onClick={() => remove(item.id)} className="ds-tap min-h-9 px-2 text-[0.8rem] underline" aria-label={`Remove the reminder for ${item.label || "your moment"}`}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {notificationsOn === false ? (
        <p className="mt-3 text-[0.8rem]" style={{ color: "var(--ds-text-secondary)" }}>
          Turn on notifications (and &ldquo;Before a planned Moment&rdquo;) in{" "}
          <Link href="/profile/notifications" className="underline">
            Settings → Notifications
          </Link>{" "}
          to use this.
        </p>
      ) : open ? (
        <div className="mt-3 space-y-2.5">
          <label className="block text-[0.82rem] font-medium">
            What is it? <span style={{ color: "var(--ds-text-muted)" }}>(optional)</span>
            <input
              type="text"
              value={label}
              maxLength={80}
              onChange={(event) => setLabel(event.target.value)}
              placeholder="An interview, a hard conversation…"
              className="mt-1 min-h-11 w-full rounded-[var(--ds-radius-sm)] border px-3 text-sm"
              style={{ borderColor: "var(--ds-border)", background: "var(--ds-bg)" }}
            />
          </label>
          <label className="block text-[0.82rem] font-medium">
            When
            <input
              type="datetime-local"
              value={at}
              min={localInputValue(new Date())}
              onChange={(event) => setAt(event.target.value)}
              className="mt-1 min-h-11 w-full rounded-[var(--ds-radius-sm)] border px-3 text-sm"
              style={{ borderColor: "var(--ds-border)", background: "var(--ds-bg)" }}
            />
          </label>
          <p className="text-[0.74rem]" style={{ color: "var(--ds-text-muted)" }}>
            The lock screen just says a Moment is coming up, unless you&rsquo;ve chosen to show details.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={save}
              disabled={busy || !at}
              className="ds-tap min-h-11 flex-1 rounded-full px-4 text-sm font-semibold disabled:opacity-50"
              style={{ background: "var(--ds-accent)", color: "var(--ds-accent-on)" }}
            >
              {busy ? "Saving…" : "Remind me"}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="ds-tap min-h-11 rounded-full border px-4 text-sm font-semibold" style={{ borderColor: "var(--ds-border)" }}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={openPlanner}
          disabled={notificationsOn === null}
          className="ds-tap mt-3 min-h-11 w-full rounded-full border px-4 text-sm font-semibold disabled:opacity-50"
          style={{ borderColor: "var(--ds-border)" }}
        >
          Remind me before it
        </button>
      )}
      <p role="status" aria-live="polite" className="mt-2 min-h-[1em] text-[0.78rem]" style={{ color: message && !message.ok ? "var(--ds-error)" : "var(--ds-text-secondary)" }}>
        {message?.text ?? ""}
      </p>
    </section>
  );
}
