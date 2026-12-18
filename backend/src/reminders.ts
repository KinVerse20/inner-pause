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

export const NOTIFICATION_KINDS = ["gentle", "practice", "moments", "evening", "pass"] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/** What each kind is when the device hasn't chosen: the gentle reminder, Practice, Moments and the Pass on; the evening check in off. */
export const KIND_DEFAULTS: Record<NotificationKind, boolean> = {
  gentle: true,
  practice: true,
  moments: true,
  evening: false,
  pass: true,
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

const pick = <T>(items: readonly T[], seed: string) => items[[...seed].reduce((sum, char) => sum + char.charCodeAt(0), 0) % items.length];

const GENTLE_LINES = [
  "A few quiet minutes for yourself? Your Pause is ready.",
  "Time for a small Pause. Ten minutes, just for you.",
  "However the day is going, a Pause can help you reset.",
  "Breathe out. A Pause is here when you want it.",
  "A little space in your day: your Pause is ready.",
] as const;

/** The gentle daily Pause reminder. Names nothing personal, so it's the same with or without details. */
export function gentleMessage(localDate: string) {
  return { title: "Inner Pause", body: pick(GENTLE_LINES, localDate), tag: `gentle-${localDate}`, url: "/" };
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
      body: `Your invite's full access ends ${daysLeft <= 1 ? "tomorrow" : `in ${daysLeft} days`} (${endsOn}). Your free Sleep and Calm Pauses stay.`,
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
