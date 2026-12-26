"use client";

import { track } from "@/lib/analytics";
import { changeNotificationSettings, enableNotifications, pushSupport, readPushStatus } from "@/lib/programme-notifications";
import type { RoutineId } from "@/lib/routine-ids";
import { readRoutineTimes, writeRoutineTimes } from "@/lib/routines";

// Daily routines' reminders: a time switches one on for this phone, none
// switches it off. Turning one on also turns on notifications here (it's
// a tap, so the browser may ask), and the server sends at that time
// (backend/src/push-scheduler.ts).

export type RoutineSaveResult = { ok: boolean; message: string };

export async function saveRoutineTime(id: RoutineId, time: string | null): Promise<RoutineSaveResult> {
  if (time !== null && !/^\d{2}:\d{2}$/.test(time)) return { ok: false, message: "Pick a time." };
  if (time !== null) {
    const status = await readPushStatus();
    const ready = status.permission === "granted" && status.subscribed && status.device?.active && status.device.enabled;
    if (!ready) {
      const enabled = await enableNotifications();
      if (!enabled.ok) return enabled;
    }
  }
  const saved = await changeNotificationSettings({ routines: { [id]: time }, ...(time ? { kinds: { routine: true } } : {}) });
  if (!saved.ok) {
    // Switching off with notifications already off on this phone: nothing will come anyway.
    if (time !== null) return saved;
  }
  const times = readRoutineTimes();
  if (time) times[id] = time;
  else delete times[id];
  writeRoutineTimes(times);
  if (time) track("routine_on", { kind: id });
  return { ok: true, message: time ? "Saved. We'll remind you every day." : "Reminder off." };
}

/** What the server has for this phone, copied here so Home shows it (another device's changes, or a reinstall). */
export async function syncRoutineTimes() {
  // Notifications off or blocked here: no reminder can come, so Home shows none.
  if (pushSupport() !== "ok" || Notification.permission !== "granted") {
    if (Object.keys(readRoutineTimes()).length) writeRoutineTimes({});
    return;
  }
  const status = await readPushStatus();
  if (status.configured === null) return; // offline: keep what's shown
  if (!status.device || !status.subscribed) {
    writeRoutineTimes({});
    return;
  }
  const routines = status.device.enabled && status.device.kinds.routine ? (status.device.routines ?? {}) : {};
  writeRoutineTimes(routines);
}
