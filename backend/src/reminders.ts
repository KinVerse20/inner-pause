import { CALM_LINES } from "./calm-lines";

// Practice reminders: when one is due, and what it says. Pure, so it's
// tested without a database or a push service (tests/reminders.test.mjs).
// The sender that uses this lives in push-scheduler.ts.

/** The five Practice paths (frontend/lib/programme-data.ts), as named in the app. */
export const PRACTICE_PATH_NAMES: Record<string, string> = {
  confidence: "Confidence",
  anxiety: "Uncertainty",
  focus: "Focus",
  reactivity: "Emotional Regulation",
  sleep: "Rest",
};

export const isPracticePathId = (value: unknown): value is string => typeof value === "string" && value in PRACTICE_PATH_NAMES;

/** How long after the chosen time a missed reminder may still go out (server down, say). */
export const CATCH_UP_MINUTES = 120;

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function parseReminderTime(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = TIME_PATTERN.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export function isValidTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** The calendar date and minute of the day it is now, where the listener is. */
export function localClock(now: Date, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

export interface ReminderSchedule {
  reminderTime: string;
  timezone: string;
  lastSentLocalDate?: string;
}

/**
 * The local date to send for, or null if nothing is due: once a local day,
 * at or after the chosen time, and not later than the catch-up window.
 */
export function dueLocalDate(schedule: ReminderSchedule, now: Date): string | null {
  const target = parseReminderTime(schedule.reminderTime);
  if (target === null || !isValidTimeZone(schedule.timezone)) return null;
  const { date, minutes } = localClock(now, schedule.timezone);
  if (schedule.lastSentLocalDate === date) return null;
  return minutes >= target && minutes < target + CATCH_UP_MINUTES ? date : null;
}

/** The longest task a reminder carries (they're one sentence). */
export const MAX_TASK_LENGTH = 200;

/** "Did you get to: label one doubtful thought?", from a task as written. */
export function taskQuestion(task: string) {
  let text = task.trim().replace(/\.(["”’]?)$/, "$1");
  if (/^[A-Z][a-z]/.test(text)) text = text[0].toLowerCase() + text.slice(1);
  return `Did you get to: ${text}?`;
}

/** What a reminder says when it may not show details: nothing about the path or its task. */
export const DISCREET_REMINDER = {
  title: "Inner Pause",
  body: "A few quiet minutes are ready for you, whenever you are.",
} as const;

/**
 * What the notification says (service worker: frontend/public/sw.js). A lock
 * screen can be read by anyone, so by default it names nothing: not the path
 * ("Uncertainty", "Rest") and not the day's task. With details switched on
 * (You → Notifications), it names the path or asks about the task.
 */
export function reminderMessage(pathId: string, localDate: string, task?: string, details = false) {
  const name = PRACTICE_PATH_NAMES[pathId];
  const common = { tag: `practice-${pathId}-${localDate}`, url: `/practice/${pathId}` };
  if (!details) return { ...DISCREET_REMINDER, ...common };
  return {
    title: "Your Practice is ready",
    body: task
      ? taskQuestion(task)
      : name
        ? `A few minutes for your ${name} path. Small steps count.`
        : "A few minutes for your Practice. Small steps count.",
    ...common,
  };
}

/** The "Send a test notification" message. */
export function testMessage() {
  return {
    title: "Inner Pause",
    body: "Notifications work on this device.",
    tag: "innerpause-test",
    url: "/profile/notifications",
  };
}

// ---------------------------------------------------------------------------
// The five kinds of notification (You → Notifications, founder's feedback 15
// Dec 2026): one main switch, then each kind on or off.

export const NOTIFICATION_KINDS = ["gentle", "practice", "moments", "evening", "pass", "routine"] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/** What each kind is when the device hasn't chosen: Practice, Moments and the Pass on; daily calm and the evening check in off. */
export const KIND_DEFAULTS: Record<NotificationKind, boolean> = {
  // Daily calm is asked for, never assumed (first check-in, or Settings).
  gentle: false,
  practice: true,
  moments: true,
  evening: false,
  pass: true,
  // Daily routines: on, but nothing goes out until a routine has a time.
  routine: true,
};

export const DEFAULT_GENTLE_TIME = "13:00";
export const DEFAULT_EVENING_TIME = "21:30";
/** How long before a planned Moment its reminder comes. */
export const MOMENT_LEAD_MINUTES = 15;

export const isNotificationKind = (value: unknown): value is NotificationKind => typeof value === "string" && (NOTIFICATION_KINDS as readonly string[]).includes(value);

export interface DeviceSettings {
  enabled?: boolean;
  kinds?: Partial<Record<NotificationKind, boolean>>;
}

/** Whether this device gets a kind: the main switch on, and the kind on (or on by default). */
/**
 * A device set up before the main switch existed (no `enabled` yet) only had
 * the Practice reminder: it keeps just that and the Pass notice until the
 * person opens the new Notifications screen, so nobody gets new kinds unasked.
 */
function defaultFor(device: DeviceSettings, kind: NotificationKind) {
  if (device.enabled === undefined && (kind === "gentle" || kind === "moments" || kind === "evening")) return false;
  return KIND_DEFAULTS[kind];
}

export function kindOn(device: DeviceSettings, kind: NotificationKind) {
  if (device.enabled === false) return false;
  return device.kinds?.[kind] ?? defaultFor(device, kind);
}

/** Every kind as this device has it, defaults filled in. */
export function kindsOf(device: DeviceSettings): Record<NotificationKind, boolean> {
  return Object.fromEntries(NOTIFICATION_KINDS.map((kind) => [kind, device.kinds?.[kind] ?? defaultFor(device, kind)])) as Record<NotificationKind, boolean>;
}

/** Daily calm: every day, or Mon, Wed and Fri. */
export const CALM_DAYS = ["daily", "3week"] as const;
export type CalmDays = (typeof CALM_DAYS)[number];
export const isCalmDays = (value: unknown): value is CalmDays => typeof value === "string" && (CALM_DAYS as readonly string[]).includes(value);

/** Quiet hours: daily calm only between 07:00 and 22:30 (22:00-22:30 is a before-sleep time). */
export const CALM_EARLIEST = "07:00";
export const CALM_LATEST = "22:30";
export function isCalmTime(value: unknown) {
  const minutes = parseReminderTime(value);
  return minutes !== null && minutes >= parseReminderTime(CALM_EARLIEST)! && minutes <= parseReminderTime(CALM_LATEST)!;
}

/** Whether daily calm goes out on this local date: every day, or Mon, Wed and Fri. */
export function calmDayDue(days: CalmDays | undefined, localDate: string) {
  if (days !== "3week") return true;
  const weekday = new Date(`${localDate}T12:00:00Z`).getUTCDay();
  return weekday === 1 || weekday === 3 || weekday === 5;
}

/** No line comes back to the same device within this many days. */
export const CALM_REPEAT_DAYS = 60;

/**
 * The line for this device today: one it hasn't had in the last 60 days,
 * picked from the date so it's the same if a send is retried.
 */
export function calmLineIndex(localDate: string, sent: Array<{ i: number; on: string }> = []) {
  const cutoff = new Date(`${localDate}T00:00:00Z`).getTime() - CALM_REPEAT_DAYS * 24 * 60 * 60 * 1000;
  const recent = new Set(sent.filter((item) => new Date(`${item.on}T00:00:00Z`).getTime() > cutoff).map((item) => item.i));
  const free = CALM_LINES.map((_, index) => index).filter((index) => !recent.has(index));
  const choices = free.length ? free : CALM_LINES.map((_, index) => index);
  const seed = [...localDate].reduce((sum, char) => sum * 31 + char.charCodeAt(0), 7) >>> 0;
  return choices[seed % choices.length];
}

/** Daily calm: one quiet line, no button. A tap opens Home. Names nothing personal. */
export function calmMessage(localDate: string, index: number) {
  return { title: "Inner Pause", body: CALM_LINES[index] ?? CALM_LINES[0], tag: `calm-${localDate}`, url: "/" };
}

/** The evening check in: a minute with your journal before bed. */
export function eveningMessage(localDate: string) {
  return { title: "Inner Pause", body: "How was today? A minute to check in with yourself before bed.", tag: `evening-${localDate}`, url: "/journey" };
}

/** Before a Moment planned in Coming up. With details off, it doesn't say what the moment is. */
export function plannedMomentMessage(moment: { id: string; label?: string }, details: boolean) {
  const what = details && moment.label ? `${moment.label} is in ${MOMENT_LEAD_MINUTES} minutes.` : `Your moment is in ${MOMENT_LEAD_MINUTES} minutes.`;
  return { title: "Inner Pause", body: `${what} A 5 minute Pause to get ready?`, tag: `moment-${moment.id}`, url: "/moments?mode=before" };
}

/** The Pass ending: 7 days and 1 day before (pass-reminders.ts). */
export function passEndingMessage(daysLeft: number, endsOn: string, fromInvite = false) {
  if (fromInvite) {
    return {
      title: "Your free access",
      body: `Your invite's full access ends ${daysLeft <= 1 ? "tomorrow" : `in ${daysLeft} days`} (${endsOn}). Your 2 free Pauses stay, if you have not used them.`,
      tag: `pass-${endsOn}-${daysLeft}`,
      url: "/profile/pass",
    };
  }
  return {
    title: "Your Inner Pause Pass",
    body: daysLeft <= 1 ? `It ends tomorrow (${endsOn}). Renew to keep every Pause.` : `It ends in ${daysLeft} days, on ${endsOn}. Renew to keep every Pause.`,
    tag: `pass-${endsOn}-${daysLeft}`,
    url: "/profile/pass",
  };
}

// ---------------------------------------------------------------------------
// Daily routines (26 Dec 2026): a morning, afternoon and evening Pause, each
// at the time the person picks on Home. A tap on the notification opens that
// routine's Pause (frontend/lib/routines.ts).

export const ROUTINE_IDS = ["morning", "afternoon", "evening"] as const;
export type RoutineId = (typeof ROUTINE_IDS)[number];
export const isRoutineId = (value: unknown): value is RoutineId => typeof value === "string" && (ROUTINE_IDS as readonly string[]).includes(value);

const ROUTINE_TEXT: Record<RoutineId, string> = {
  morning: "Your morning routine is ready. A quiet start to the day.",
  afternoon: "Time for your afternoon breather. A few slow breaths.",
  evening: "Your evening wind down is ready. Let the day go.",
};

/** A routine's notification: names only the routine, nothing personal. */
export function routineMessage(id: RoutineId, localDate: string) {
  return { title: "Inner Pause", body: ROUTINE_TEXT[id], tag: `routine-${id}-${localDate}`, url: `/routine/${id}` };
}

/** Daily calm stays quiet when a routine comes within this many minutes of it. */
export const ROUTINE_CALM_GAP_MINUTES = 60;

/** Whether one of these routine times is within an hour of the daily calm time (then only the routine goes out). */
export function routineNearCalm(routines: Partial<Record<RoutineId, string>> | undefined, calmTime: string) {
  const calm = parseReminderTime(calmTime);
  if (calm === null) return false;
  return Object.values(routines ?? {}).some((time) => {
    const at = parseReminderTime(time);
    if (at === null) return false;
    const gap = Math.abs(at - calm);
    return Math.min(gap, 24 * 60 - gap) < ROUTINE_CALM_GAP_MINUTES;
  });
}
