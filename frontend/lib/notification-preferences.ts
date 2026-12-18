"use client";

// You -> Notifications: the five kinds of notification (founder's feedback,
// 15 Dec 2026). The server keeps each device's choices
// (backend/src/reminders.ts NOTIFICATION_KINDS, KIND_DEFAULTS); this is how
// they're named and described on the screen.
export type NotificationKind = "gentle" | "practice" | "moments" | "evening" | "pass";

export const NOTIFICATION_KINDS: Array<{ id: NotificationKind; label: string; description: string; time?: "gentleTime" | "eveningTime" }> = [
  { id: "gentle", label: "Gentle Pause reminder", description: "Once a day, to take a few quiet minutes.", time: "gentleTime" },
  { id: "practice", label: "Practice reminder", description: "Every day, at the time you chose for your path." },
  { id: "moments", label: "Before a planned Moment", description: "15 minutes before something you've planned in Moments → Coming up." },
  { id: "evening", label: "Evening check in", description: "In the evening, to think about your day.", time: "eveningTime" },
  { id: "pass", label: "Pass renewal", description: "A week and a day before your Pass ends." },
];

export const DEFAULT_KINDS: Record<NotificationKind, boolean> = { gentle: true, practice: true, moments: true, evening: false, pass: true };
