"use client";

// You -> Notifications: the five kinds of notification (founder's feedback,
// 15 Dec 2026). The server keeps each device's choices
// (backend/src/reminders.ts NOTIFICATION_KINDS, KIND_DEFAULTS); this is how
// they're named and described on the screen.
export type NotificationKind = "gentle" | "practice" | "moments" | "evening" | "pass" | "routine";

export const NOTIFICATION_KINDS: Array<{ id: NotificationKind; label: string; description: string; time?: "gentleTime" | "eveningTime" }> = [
  { id: "routine", label: "Daily routines", description: "Your morning, afternoon or evening Pause, at the time you set. Tap to start." },
  { id: "gentle", label: "Daily calm", description: "One calm line, at the time you pick. Nothing to tap.", time: "gentleTime" },
  { id: "practice", label: "Practice reminder", description: "Every day, at the time you chose for your path." },
  { id: "moments", label: "Before a planned Moment", description: "15 minutes before something you've planned in Moments → Coming up." },
  { id: "evening", label: "Evening check in", description: "In the evening, to think about your day.", time: "eveningTime" },
  { id: "pass", label: "Pass renewal", description: "A week and a day before your Pass ends." },
];

export const DEFAULT_KINDS: Record<NotificationKind, boolean> = { gentle: false, practice: true, moments: true, evening: false, pass: true, routine: true };

/** Daily calm: every day, or Mon, Wed and Fri (backend/src/reminders.ts CALM_DAYS). */
export type CalmDays = "daily" | "3week";
export const CALM_DAYS_OPTIONS: Array<{ id: CalmDays; label: string }> = [
  { id: "daily", label: "Daily" },
  { id: "3week", label: "3 a week" },
];
/** Quiet hours: daily calm only between these times. */
export const CALM_EARLIEST = "07:00";
export const CALM_LATEST = "22:30";
