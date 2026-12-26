import { Hono } from "hono";

import { getVerifiedSession } from "../auth/session";
import { invalidBody, readJsonObject } from "../http";
import { countRecent, recordEvent } from "../rate-limit";
import { randomUUID } from "node:crypto";

import {
  addPlannedMoment,
  clearPracticeReminder,
  deactivateSubscription,
  findSubscription,
  moveSubscription,
  removePlannedMoment,
  saveDevice,
  saveSubscription,
  updateSubscription,
  type PushSubscriptionDocument,
} from "../push-store";
import { ensureVapid, sendPush, vapidConfig } from "../push-scheduler";
import {
  DEFAULT_EVENING_TIME,
  DEFAULT_GENTLE_TIME,
  isCalmDays,
  isCalmTime,
  isNotificationKind,
  isPracticePathId,
  isRoutineId,
  isValidTimeZone,
  kindsOf,
  MAX_TASK_LENGTH,
  parseReminderTime,
  PRACTICE_PATH_NAMES,
  testMessage,
  type NotificationKind,
  type RoutineId,
} from "../reminders";

// Practice reminders (ported from Kinverse's /practices/push-subscriptions,
// on our cookie sessions). The app subscribes the device when you start a
// path (frontend/lib/programme-notifications.ts); push-scheduler.ts sends.
export const practiceRoutes = new Hono();

const BASE64URL = /^[A-Za-z0-9_-]+=*$/;
const key = (value: unknown, max: number) => (typeof value === "string" && value.length > 0 && value.length <= max && BASE64URL.test(value) ? value : null);

function pushEndpoint(value: unknown) {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

/** A browser PushSubscription's endpoint and keys, checked. */
function pushTarget(value: unknown) {
  const subscription = (value ?? {}) as Record<string, unknown>;
  const keys = (subscription.keys ?? {}) as Record<string, unknown>;
  const endpoint = pushEndpoint(subscription.endpoint);
  const p256dh = key(keys.p256dh, 200);
  const auth = key(keys.auth, 100);
  return endpoint && p256dh && auth ? { endpoint, keys: { p256dh, auth } } : null;
}

/** A subscription request, checked; or what's wrong with it. */
export function parseSubscriptionBody(body: Record<string, unknown>) {
  const target = pushTarget(body.subscription);
  if (!target) return { error: "A valid push subscription is required." } as const;
  if (!isPracticePathId(body.pathId)) return { error: "Unknown Practice path." } as const;
  if (parseReminderTime(body.reminderTime) === null) return { error: "Reminder time must look like 20:00." } as const;
  if (!isValidTimeZone(body.timezone)) return { error: "Unknown time zone." } as const;
  // Optional: the task the reminder asks about. Missing clears it.
  const task = typeof body.task === "string" ? body.task.trim().slice(0, MAX_TASK_LENGTH) : "";
  return {
    value: {
      ...target,
      pathId: body.pathId,
      reminderTime: body.reminderTime as string,
      timezone: body.timezone,
      task: task || undefined,
      // Optional: lock-screen details. Missing keeps what the device had.
      ...(typeof body.details === "boolean" ? { details: body.details } : {}),
    },
  } as const;
}

// Public: the key the browser subscribes with. Null while reminders aren't set up.
practiceRoutes.get("/push-config", (c) => c.json({ publicKey: vapidConfig()?.publicKey ?? null }));

practiceRoutes.post("/push-subscriptions", async (c) => {
  const verified = await getVerifiedSession(c);
  if (!verified) return c.json({ error: "Sign in to get reminders when the app is closed." }, 401);
  const body = await readJsonObject(c);
  if (!body) return invalidBody(c);
  const parsed = parseSubscriptionBody(body);
  if ("error" in parsed) return c.json({ error: parsed.error }, 400);
  await saveSubscription({ userId: verified.record._id.toString(), ...parsed.value });
  return c.json({ ok: true });
});

// The Practice reminder stops (path finished, or switched off). The device's
// other notifications carry on.
practiceRoutes.delete("/push-subscriptions", async (c) => {
  const verified = await getVerifiedSession(c);
  if (!verified) return c.json({ error: "Authentication required." }, 401);
  const body = await readJsonObject(c);
  const endpoint = pushEndpoint(body?.endpoint);
  if (!endpoint) return c.json({ error: "A push endpoint is required." }, 400);
  await clearPracticeReminder(verified.record._id.toString(), endpoint);
  return c.json({ ok: true });
});

/** The kinds in a request: only known kinds, each true or false. Null when malformed. */
function kindsField(value: unknown): Partial<Record<NotificationKind, boolean>> | null | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const entries = Object.entries(value as Record<string, unknown>);
  if (!entries.every(([kind, on]) => isNotificationKind(kind) && typeof on === "boolean")) return null;
  return Object.fromEntries(entries) as Partial<Record<NotificationKind, boolean>>;
}

/** The settings a request may change, checked; or what's wrong. */
function settingsChanges(body: Record<string, unknown>) {
  const changes: Partial<Pick<PushSubscriptionDocument, "enabled" | "gentleTime" | "eveningTime" | "calmDays" | "details">> & {
    kinds?: Partial<Record<NotificationKind, boolean>>;
    routines?: Partial<Record<RoutineId, string | null>>;
  } = {};
  if (body.enabled !== undefined) {
    if (typeof body.enabled !== "boolean") return { error: "Enabled must be true or false." } as const;
    changes.enabled = body.enabled;
  }
  const kinds = kindsField(body.kinds);
  if (kinds === null) return { error: "Unknown notification kind." } as const;
  if (kinds) changes.kinds = kinds;
  for (const field of ["gentleTime", "eveningTime"] as const) {
    if (body[field] === undefined) continue;
    if (parseReminderTime(body[field]) === null) return { error: "Times must look like 20:00." } as const;
    if (field === "gentleTime" && !isCalmTime(body[field])) return { error: "Daily calm can be between 7:00 am and 10:30 pm." } as const;
    changes[field] = body[field] as string;
  }
  if (body.calmDays !== undefined) {
    if (!isCalmDays(body.calmDays)) return { error: "Daily calm is daily or 3 a week." } as const;
    changes.calmDays = body.calmDays;
  }
  if (body.details !== undefined) {
    if (typeof body.details !== "boolean") return { error: "Details must be true or false." } as const;
    changes.details = body.details;
  }
  // Daily routines: { morning: "07:30" } switches one on at that time, null switches it off.
  if (body.routines !== undefined) {
    if (typeof body.routines !== "object" || body.routines === null || Array.isArray(body.routines)) return { error: "Unknown routine." } as const;
    const routines: Partial<Record<RoutineId, string | null>> = {};
    for (const [id, time] of Object.entries(body.routines as Record<string, unknown>)) {
      if (!isRoutineId(id)) return { error: "Unknown routine." } as const;
      if (time !== null && parseReminderTime(time) === null) return { error: "Times must look like 07:30." } as const;
      routines[id] = time as string | null;
    }
    changes.routines = routines;
  }
  return { value: changes } as const;
}

/**
 * You → Notifications turned on (or changed) on this device: its push
 * subscription and settings. Needs no Practice path.
 */
practiceRoutes.post("/notifications/device", async (c) => {
  const verified = await getVerifiedSession(c);
  if (!verified) return c.json({ error: "Sign in to get notifications." }, 401);
  const body = await readJsonObject(c);
  if (!body) return invalidBody(c);
  const target = pushTarget(body.subscription);
  if (!target) return c.json({ error: "A valid push subscription is required." }, 400);
  if (!isValidTimeZone(body.timezone)) return c.json({ error: "Unknown time zone." }, 400);
  const parsed = settingsChanges(body);
  if ("error" in parsed) return c.json({ error: parsed.error }, 400);
  const { routines, ...settings } = parsed.value;
  const userId = verified.record._id.toString();
  await saveDevice({ userId, ...target, timezone: body.timezone, enabled: true, ...settings });
  if (routines) await updateSubscription(userId, target.endpoint, { routines });
  return c.json({ ok: true });
});

const MAX_MOMENT_LABEL = 80;
const MAX_MOMENT_AHEAD_MS = 60 * 24 * 60 * 60 * 1000;

/** A Moment planned in Coming up: a reminder 15 minutes before it. */
practiceRoutes.post("/notifications/moments", async (c) => {
  const verified = await getVerifiedSession(c);
  if (!verified) return c.json({ error: "Authentication required." }, 401);
  const body = await readJsonObject(c);
  if (!body) return invalidBody(c);
  const endpoint = pushEndpoint(body.endpoint);
  if (!endpoint) return c.json({ error: "A push endpoint is required." }, 400);
  const at = typeof body.at === "string" ? new Date(body.at) : null;
  const now = Date.now();
  if (!at || Number.isNaN(at.getTime()) || at.getTime() <= now || at.getTime() > now + MAX_MOMENT_AHEAD_MS) {
    return c.json({ error: "Pick a time later today or in the next few weeks." }, 400);
  }
  const label = typeof body.label === "string" ? body.label.trim().slice(0, MAX_MOMENT_LABEL) : "";
  const moment = { id: randomUUID(), at, ...(label ? { label } : {}) };
  const saved = await addPlannedMoment(verified.record._id.toString(), endpoint, moment);
  if (!saved) return c.json({ error: "Turn on notifications on this device first." }, 404);
  return c.json({ moment: { id: moment.id, at: at.toISOString(), label: label || null } });
});

practiceRoutes.delete("/notifications/moments", async (c) => {
  const verified = await getVerifiedSession(c);
  if (!verified) return c.json({ error: "Authentication required." }, 401);
  const body = await readJsonObject(c);
  const endpoint = pushEndpoint(body?.endpoint);
  const id = typeof body?.id === "string" ? body.id : "";
  if (!endpoint || !id) return c.json({ error: "Which reminder?" }, 400);
  await removePlannedMoment(verified.record._id.toString(), endpoint, id);
  return c.json({ ok: true });
});

/**
 * You → Notifications: what the server knows about this device's reminder.
 * Also keeps the time zone current, so a reminder follows you when you
 * travel (the app sends the device's zone each time it opens).
 */
practiceRoutes.post("/push-status", async (c) => {
  const configured = vapidConfig() !== null;
  const verified = await getVerifiedSession(c);
  if (!verified) return c.json({ configured, signedIn: false, reminder: null });
  const body = (await readJsonObject(c)) ?? {};
  const endpoint = pushEndpoint(body.endpoint);
  if (!endpoint) return c.json({ configured, signedIn: true, reminder: null });
  const userId = verified.record._id.toString();
  let found = await findSubscription(userId, endpoint);
  if (found && isValidTimeZone(body.timezone) && body.timezone !== found.timezone) {
    await updateSubscription(userId, endpoint, { timezone: body.timezone });
    found = { ...found, timezone: body.timezone };
  }
  const now = Date.now();
  return c.json({
    configured,
    signedIn: true,
    device: found
      ? {
          active: found.active,
          enabled: found.enabled !== false,
          kinds: kindsOf(found),
          gentleTime: found.gentleTime ?? DEFAULT_GENTLE_TIME,
          eveningTime: found.eveningTime ?? DEFAULT_EVENING_TIME,
          calmDays: found.calmDays ?? "daily",
          routines: found.routines ?? {},
          details: found.details === true,
          plannedMoments: (found.plannedMoments ?? [])
            .filter((moment) => moment.at.getTime() > now)
            .map((moment) => ({ id: moment.id, at: moment.at.toISOString(), label: moment.label ?? null })),
        }
      : null,
    reminder:
      found && found.pathId && found.reminderTime
        ? {
            active: found.active,
            pathId: found.pathId,
            pathName: PRACTICE_PATH_NAMES[found.pathId] ?? null,
            reminderTime: found.reminderTime,
            timezone: found.timezone,
            details: found.details === true,
            lastSentLocalDate: found.lastSentLocalDate ?? null,
          }
        : null,
  });
});

/** Changes this device's reminder time or lock-screen details. */
practiceRoutes.patch("/push-subscriptions", async (c) => {
  const verified = await getVerifiedSession(c);
  if (!verified) return c.json({ error: "Authentication required." }, 401);
  const body = await readJsonObject(c);
  if (!body) return invalidBody(c);
  const endpoint = pushEndpoint(body.endpoint);
  if (!endpoint) return c.json({ error: "A push endpoint is required." }, 400);
  const parsed = settingsChanges(body);
  if ("error" in parsed) return c.json({ error: parsed.error }, 400);
  const changes: Parameters<typeof updateSubscription>[2] = { ...parsed.value };
  if (body.reminderTime !== undefined) {
    if (parseReminderTime(body.reminderTime) === null) return c.json({ error: "Reminder time must look like 20:00." }, 400);
    changes.reminderTime = body.reminderTime as string;
  }
  if (body.timezone !== undefined) {
    if (!isValidTimeZone(body.timezone)) return c.json({ error: "Unknown time zone." }, 400);
    changes.timezone = body.timezone;
  }
  if (!Object.keys(changes).length) return c.json({ error: "Nothing to change." }, 400);
  const found = await updateSubscription(verified.record._id.toString(), endpoint, changes);
  if (!found) return c.json({ error: "Notifications aren't on for this device yet." }, 404);
  return c.json({ ok: true });
});

/** The browser replaced this device's subscription (service worker pushsubscriptionchange). */
practiceRoutes.post("/push-subscriptions/renew", async (c) => {
  const verified = await getVerifiedSession(c);
  if (!verified) return c.json({ error: "Authentication required." }, 401);
  const body = await readJsonObject(c);
  const oldEndpoint = pushEndpoint(body?.oldEndpoint);
  const next = pushTarget(body?.subscription);
  if (!oldEndpoint || !next) return c.json({ error: "A valid push subscription is required." }, 400);
  const moved = await moveSubscription(verified.record._id.toString(), oldEndpoint, next);
  return moved ? c.json({ ok: true }) : c.json({ error: "This device has no reminder to move." }, 404);
});

const TEST_WINDOW_MS = 10 * 60 * 1000;
const TESTS_PER_WINDOW = 5;

/**
 * "Send a test notification": one notification to this device, now. Works
 * without a Practice path, so anyone can check notifications reach them.
 * It can only reach a browser that subscribed with our key, and only says
 * our fixed test words.
 */
practiceRoutes.post("/push-test", async (c) => {
  const verified = await getVerifiedSession(c);
  if (!verified) return c.json({ error: "Sign in to send a test notification." }, 401);
  if (!ensureVapid()) return c.json({ error: "Notifications aren't switched on for Inner Pause yet.", reason: "not-configured" }, 503);
  const body = await readJsonObject(c);
  const target = pushTarget(body?.subscription);
  if (!target) return c.json({ error: "A valid push subscription is required." }, 400);
  const userId = verified.record._id.toString();
  const limitKey = `push-test:${userId}`;
  if (countRecent(limitKey, TEST_WINDOW_MS) >= TESTS_PER_WINDOW) {
    return c.json({ error: "That's a few tests already. Try again in a few minutes.", reason: "limited" }, 429);
  }
  recordEvent(limitKey, TEST_WINDOW_MS);
  const result = await sendPush(target, testMessage());
  if (result === "gone") {
    // This device's subscription is dead: its reminder can't arrive either.
    if (await findSubscription(userId, target.endpoint)) await deactivateSubscription(target.endpoint);
    return c.json({ error: "This device's notification link has expired. Turn notifications on again.", reason: "expired" }, 410);
  }
  if (result === "failed") return c.json({ error: "The notification service didn't accept it. Try again shortly.", reason: "failed" }, 502);
  return c.json({ ok: true });
});
