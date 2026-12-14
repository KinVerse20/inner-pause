import { Hono } from "hono";

import { getVerifiedSession } from "../auth/session";
import { invalidBody, readJsonObject } from "../http";
import { countRecent, recordEvent } from "../rate-limit";
import { deactivateSubscription, findSubscription, moveSubscription, removeSubscription, saveSubscription, updateSubscription } from "../push-store";
import { ensureVapid, sendPush, vapidConfig } from "../push-scheduler";
import { isPracticePathId, isValidTimeZone, MAX_TASK_LENGTH, parseReminderTime, PRACTICE_PATH_NAMES, testMessage } from "../reminders";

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

practiceRoutes.delete("/push-subscriptions", async (c) => {
  const verified = await getVerifiedSession(c);
  if (!verified) return c.json({ error: "Authentication required." }, 401);
  const body = await readJsonObject(c);
  const endpoint = pushEndpoint(body?.endpoint);
  if (!endpoint) return c.json({ error: "A push endpoint is required." }, 400);
  await removeSubscription(verified.record._id.toString(), endpoint);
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
  return c.json({
    configured,
    signedIn: true,
    reminder: found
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
  const changes: { reminderTime?: string; details?: boolean; timezone?: string } = {};
  if (body.reminderTime !== undefined) {
    if (parseReminderTime(body.reminderTime) === null) return c.json({ error: "Reminder time must look like 20:00." }, 400);
    changes.reminderTime = body.reminderTime as string;
  }
  if (body.details !== undefined) {
    if (typeof body.details !== "boolean") return c.json({ error: "Details must be true or false." }, 400);
    changes.details = body.details;
  }
  if (body.timezone !== undefined) {
    if (!isValidTimeZone(body.timezone)) return c.json({ error: "Unknown time zone." }, 400);
    changes.timezone = body.timezone;
  }
  if (!Object.keys(changes).length) return c.json({ error: "Nothing to change." }, 400);
  const found = await updateSubscription(verified.record._id.toString(), endpoint, changes);
  if (!found) return c.json({ error: "This device has no reminder yet." }, 404);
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
