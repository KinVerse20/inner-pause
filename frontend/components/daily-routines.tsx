"use client";

import Link from "next/link";
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import { IconMoon, IconReset, IconSun } from "@/components/pause-icons";
import { ToggleSwitch } from "@/components/toggle-switch";
import { haptic } from "@/lib/haptics";
import { saveRoutineTime, syncRoutineTimes } from "@/lib/routine-reminders";
import { formatRoutineTime, readRoutineTimes, ROUTINES, subscribeRoutineTimes, type Routine, type RoutineId, type RoutineTimes } from "@/lib/routines";

// Home → "Your day" (founder, 26 Dec 2026): a morning, afternoon and evening
// routine. Each card shows its reminder time, or "Set a time". A tap opens
// a small sheet: remind me every day at a time, or play it now. No new menu.

const ICONS: Record<RoutineId, typeof IconSun> = { morning: IconSun, afternoon: IconReset, evening: IconMoon };
const TONES: Record<RoutineId, string> = { morning: "var(--ds-outcome-confidence)", afternoon: "var(--ds-outcome-reset)", evening: "var(--ds-outcome-sleep)" };

const EMPTY: RoutineTimes = {};
let cache: { raw: string; value: RoutineTimes } = { raw: "", value: EMPTY };
function snapshot() {
  const value = readRoutineTimes();
  const raw = JSON.stringify(value);
  if (raw !== cache.raw) cache = { raw, value };
  return cache.value;
}

export function useRoutineTimes() {
  return useSyncExternalStore(subscribeRoutineTimes, snapshot, () => EMPTY);
}

export function DailyRoutines() {
  const times = useRoutineTimes();
  const [open, setOpen] = useState<RoutineId | null>(null);

  useEffect(() => {
    void syncRoutineTimes().catch(() => undefined);
  }, []);

  const routine = ROUTINES.find((item) => item.id === open) ?? null;

  return (
    <section aria-labelledby="your-day-title">
      <div className="mb-2.5 flex items-baseline justify-between gap-3">
        <h2 id="your-day-title" className="ds-h2">
          Your day
        </h2>
        <p className="text-[0.8rem]" style={{ color: "var(--ds-text-secondary)" }}>
          A Pause at the same time each day
        </p>
      </div>
      <div className="grid grid-cols-3 gap-2.5">
        {ROUTINES.map((item) => {
          const Icon = ICONS[item.id];
          const time = times[item.id];
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                haptic("tap");
                setOpen(item.id);
              }}
              aria-haspopup="dialog"
              aria-label={`${item.label}, ${item.name}. ${time ? `Reminder at ${formatRoutineTime(time)}` : "No reminder yet"}`}
              data-routine={item.id}
              className="ds-card ds-card-lift ds-tap flex min-h-[6.4rem] flex-col items-center justify-center gap-1 px-1.5 py-3 text-center"
            >
              <span className="grid h-10 w-10 place-items-center rounded-full" style={{ background: `color-mix(in srgb, ${TONES[item.id]} 16%, transparent)`, color: TONES[item.id] }}>
                <Icon className="h-[1.15rem] w-[1.15rem]" />
              </span>
              <span className="mt-0.5 text-[0.88rem] font-semibold leading-tight">{item.label}</span>
              <span className="text-[0.74rem] leading-tight" style={{ color: time ? "var(--ds-text-secondary)" : "var(--ds-accent)" }}>
                {time ? formatRoutineTime(time) : "Set a time"}
              </span>
            </button>
          );
        })}
      </div>
      {routine ? <RoutineSheet routine={routine} time={times[routine.id] ?? null} onClose={() => setOpen(null)} /> : null}
    </section>
  );
}

function RoutineSheet({ routine, time, onClose }: { routine: Routine; time: string | null; onClose: () => void }) {
  const titleId = useId();
  const timeId = useId();
  const [draft, setDraft] = useState(time ?? routine.defaultTime);
  const [on, setOn] = useState(Boolean(time));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const Icon = ICONS[routine.id];

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const save = async (nextOn: boolean, nextTime: string) => {
    setBusy(true);
    setMessage(nextOn ? { ok: true, text: "Turning on reminders. The first time can take up to 30 seconds." } : null);
    const result = await saveRoutineTime(routine.id, nextOn ? nextTime : null);
    setBusy(false);
    setMessage({ ok: result.ok, text: result.message });
    if (result.ok) setOn(nextOn);
  };

  const toggle = (next: boolean) => {
    haptic("tap");
    void save(next, draft);
  };

  const changeTime = (value: string) => {
    setDraft(value);
    if (on && /^\d{2}:\d{2}$/.test(value)) void save(true, value);
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="presentation">
      <button type="button" aria-label="Close" onClick={onClose} className="sheet-backdrop absolute inset-0 cursor-default" style={{ background: "rgba(15, 23, 42, 0.35)" }} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="sheet-panel relative max-h-[85dvh] w-full max-w-[30rem] overflow-y-auto rounded-t-[1.75rem] px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-3"
        style={{ background: "var(--ds-surface)" }}
      >
        <span className="mx-auto mb-5 block h-1 w-10 rounded-full" style={{ background: "var(--ds-border)" }} aria-hidden="true" />
        <div className="flex items-start gap-3.5">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full" style={{ background: `color-mix(in srgb, ${TONES[routine.id]} 16%, transparent)`, color: TONES[routine.id] }} aria-hidden="true">
            <Icon className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="ds-label uppercase" style={{ color: "var(--ds-text-muted)" }}>
              {routine.label}
            </p>
            <h2 id={titleId} className="ds-h2 mt-0.5">
              {routine.name}
            </h2>
            <p className="mt-1 text-[0.9rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
              {routine.line}
            </p>
          </div>
        </div>

        <div className="mt-5 rounded-[var(--ds-radius-md)] px-4 py-1.5" style={{ background: "var(--ds-bg)" }}>
          <div className="flex items-center gap-3 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block text-[0.92rem] font-medium">Remind me every day</span>
              <span className="block text-[0.76rem]" style={{ color: "var(--ds-text-secondary)" }}>
                Tap the notification and it opens, ready to start.
              </span>
            </span>
            <ToggleSwitch checked={on} onChange={toggle} label="Remind me every day" disabled={busy} />
          </div>
          <div className="flex items-center gap-3 border-t py-2.5" style={{ borderColor: "var(--ds-border)" }}>
            <label htmlFor={timeId} className="min-w-0 flex-1 text-[0.86rem]" style={{ color: "var(--ds-text-secondary)" }}>
              At
            </label>
            <input
              id={timeId}
              type="time"
              value={draft}
              disabled={busy}
              onChange={(event) => changeTime(event.target.value)}
              className="min-h-11 rounded-[var(--ds-radius-sm)] border px-3 text-sm"
              style={{ borderColor: "var(--ds-border)", background: "var(--ds-surface)" }}
            />
          </div>
        </div>
        <p role="status" aria-live="polite" className="mt-2 min-h-[1.2em] px-1 text-[0.8rem]" style={{ color: message && !message.ok ? "var(--ds-error)" : "var(--ds-text-secondary)" }}>
          {message?.text ?? ""}
        </p>

        <Link
          href={`/routine/${routine.id}`}
          onClick={() => haptic("moment")}
          className="ds-filled mt-3 w-full"
        >
          Play now
        </Link>
      </div>
    </div>,
    document.body,
  );
}

/** You → Notifications → Daily routines: each routine's reminder, on or off, and its time. */
export function RoutineReminderRows() {
  const times = useRoutineTimes();
  return (
    <div className="mt-2 space-y-1.5">
      {ROUTINES.map((routine) => (
        <RoutineReminderRow key={routine.id} routine={routine} time={times[routine.id] ?? null} />
      ))}
    </div>
  );
}

function RoutineReminderRow({ routine, time }: { routine: Routine; time: string | null }) {
  const timeId = useId();
  const [draft, setDraft] = useState(time ?? routine.defaultTime);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async (next: string | null) => {
    setBusy(true);
    const result = await saveRoutineTime(routine.id, next);
    setBusy(false);
    setError(result.ok ? "" : result.message);
  };
  return (
    <div>
      <div className="flex items-center gap-3">
        <span className="min-w-0 flex-1 text-[0.84rem]">
          {routine.label} · {routine.name}
        </span>
        {time ? (
          <>
            <label htmlFor={timeId} className="sr-only">
              {routine.label} at
            </label>
            <input
              id={timeId}
              type="time"
              value={draft}
              disabled={busy}
              onChange={(event) => {
                setDraft(event.target.value);
                if (/^\d{2}:\d{2}$/.test(event.target.value)) void save(event.target.value);
              }}
              className="min-h-11 rounded-[var(--ds-radius-sm)] border px-2.5 text-sm"
              style={{ borderColor: "var(--ds-border)", background: "var(--ds-bg)" }}
            />
          </>
        ) : null}
        <ToggleSwitch checked={Boolean(time)} onChange={(next) => void save(next ? draft : null)} label={`${routine.label} reminder`} disabled={busy} />
      </div>
      {error ? (
        <p className="mt-1 text-[0.76rem]" role="status" style={{ color: "var(--ds-error)" }}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
