"use client";

import Link from "next/link";
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import { IconChevronRight, IconMoon, IconReset, IconSun } from "@/components/pause-icons";
import { ToggleSwitch } from "@/components/toggle-switch";
import { haptic } from "@/lib/haptics";
import { saveRoutineTime, syncRoutineTimes } from "@/lib/routine-reminders";
import { formatRoutineTime, readRoutineTimes, ROUTINES, subscribeRoutineTimes, type Routine, type RoutineId, type RoutineTimes } from "@/lib/routines";

// Home → "Your day" (founder, 26 Dec 2026): one slim line under the tiles
// that says which routines are set ("Morning 7:30 am · Evening 9:30 pm"),
// or "Set a daily routine". A tap opens one sheet with all three: remind me
// every day at a time, or play it now. No new menu.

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
  const [open, setOpen] = useState(false);

  useEffect(() => {
    void syncRoutineTimes().catch(() => undefined);
  }, []);

  const set = ROUTINES.filter((routine) => times[routine.id]);
  const summary = set.length ? set.map((routine) => `${routine.label} ${formatRoutineTime(times[routine.id]!)}`).join(" · ") : "Set a daily routine";

  return (
    <>
      <button
        type="button"
        onClick={() => {
          haptic("tap");
          setOpen(true);
        }}
        aria-haspopup="dialog"
        data-testid="your-day"
        className="ds-card ds-tap flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left"
      >
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full" style={{ background: "color-mix(in srgb, var(--ds-outcome-confidence) 14%, transparent)", color: "var(--ds-outcome-confidence)" }} aria-hidden="true">
          <IconSun className="h-[1.05rem] w-[1.05rem]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[0.92rem] font-semibold leading-tight">Your day</span>
          <span className="block truncate text-[0.8rem] leading-5" style={{ color: set.length ? "var(--ds-text-secondary)" : "var(--ds-accent)" }}>
            {summary}
          </span>
        </span>
        <IconChevronRight className="h-4 w-4 shrink-0" style={{ color: "var(--ds-text-muted)" }} />
      </button>
      {open ? <RoutinesSheet times={times} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function RoutinesSheet({ times, onClose }: { times: RoutineTimes; onClose: () => void }) {
  const titleId = useId();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="presentation">
      <button type="button" aria-label="Close" onClick={onClose} className="sheet-backdrop absolute inset-0 cursor-default" style={{ background: "rgba(15, 23, 42, 0.35)" }} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="sheet-panel relative max-h-[85dvh] w-full max-w-[30rem] overflow-y-auto rounded-t-[1.75rem] px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-3"
        style={{ background: "var(--ds-surface)" }}
      >
        <span className="mx-auto mb-4 block h-1 w-10 rounded-full" style={{ background: "var(--ds-border)" }} aria-hidden="true" />
        <h2 id={titleId} className="ds-h2 px-1">
          Your day
        </h2>
        <p className="mt-1 px-1 text-[0.88rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
          A Pause at the same time each day. Tap the reminder and it opens, ready to start.
        </p>
        <div className="mt-4 space-y-2.5">
          {ROUTINES.map((routine) => (
            <RoutineCard key={routine.id} routine={routine} time={times[routine.id] ?? null} />
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function RoutineCard({ routine, time }: { routine: Routine; time: string | null }) {
  const timeId = useId();
  const [draft, setDraft] = useState(time ?? routine.defaultTime);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const Icon = ICONS[routine.id];

  const save = async (next: string | null) => {
    setBusy(true);
    setMessage(next ? { ok: true, text: "Turning on reminders. The first time can take up to 30 seconds." } : null);
    const result = await saveRoutineTime(routine.id, next);
    setBusy(false);
    setMessage({ ok: result.ok, text: result.message });
  };

  return (
    <div className="rounded-[var(--ds-radius-md)] px-3.5 py-3" style={{ background: "var(--ds-bg)" }} data-routine={routine.id}>
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full" style={{ background: `color-mix(in srgb, ${TONES[routine.id]} 16%, transparent)`, color: TONES[routine.id] }} aria-hidden="true">
          <Icon className="h-[1.1rem] w-[1.1rem]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[0.92rem] font-semibold leading-tight">
            {routine.label} · {routine.name}
          </span>
          <span className="block text-[0.78rem] leading-5" style={{ color: "var(--ds-text-secondary)" }}>
            {routine.line}
          </span>
        </span>
        <ToggleSwitch
          checked={Boolean(time)}
          onChange={(next) => {
            haptic("tap");
            void save(next ? draft : null);
          }}
          label={`Remind me: ${routine.label}`}
          disabled={busy}
        />
      </div>
      <div className="mt-2.5 flex items-center gap-2 pl-[3.25rem]">
        <label htmlFor={timeId} className="text-[0.82rem]" style={{ color: "var(--ds-text-secondary)" }}>
          At
        </label>
        <input
          id={timeId}
          type="time"
          value={draft}
          disabled={busy}
          onChange={(event) => {
            setDraft(event.target.value);
            if (time && /^\d{2}:\d{2}$/.test(event.target.value)) void save(event.target.value);
          }}
          className="min-h-10 rounded-[var(--ds-radius-sm)] border px-2.5 text-sm"
          style={{ borderColor: "var(--ds-border)", background: "var(--ds-surface)" }}
        />
        <Link
          href={`/routine/${routine.id}`}
          onClick={() => haptic("moment")}
          className="ds-tap ml-auto inline-flex min-h-10 items-center rounded-full px-4 text-[0.84rem] font-semibold"
          style={{ background: "var(--ds-accent)", color: "var(--ds-accent-on)" }}
        >
          Play now
        </Link>
      </div>
      {message ? (
        <p role="status" className="mt-1.5 pl-[3.25rem] text-[0.76rem]" style={{ color: message.ok ? "var(--ds-text-secondary)" : "var(--ds-error)" }}>
          {message.text}
        </p>
      ) : null}
    </div>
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
