import { ObjectId } from "mongodb";
import { sendNotification, setVapidDetails, WebPushError } from "web-push";

import { recordServerEvent } from "./events-store";
import {
  claimDaily,
  claimPlannedMoment,
  claimReminder,
  deactivateSubscription,
  listActiveSubscriptions,
  listActiveSubscriptionsFor,
  recordCalmLine,
  releaseDaily,
  releaseReminder,
} from "./push-store";
import {
  DEFAULT_EVENING_TIME,
  DEFAULT_GENTLE_TIME,
  dueLocalDate,
  eveningMessage,
  calmDayDue,
  calmLineIndex,
  calmMessage,
  isCalmTime,
  kindOn,
  MOMENT_LEAD_MINUTES,
  passEndingMessage,
  plannedMomentMessage,
  reminderMessage,
  ROUTINE_IDS,
  routineMessage,
  routineNearCalm,
} from "./reminders";

// Sends due notifications by web push (the five kinds, reminders.ts), once a minute, from this same
// process (one server, like the render worker). Each send is claimed first
// (push-store.ts), so it's safe to run on more than one server too.

const TICK_MS = 60 * 1000;

/** The VAPID key pair (generate once: `npx web-push generate-vapid-keys`). Null when not set up. */
export function vapidConfig() {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  const subject = process.env.VAPID_SUBJECT?.trim() || "mailto:support@theinnerpause.com";
  return { publicKey, privateKey, subject };
}

export type PushTarget = { endpoint: string; keys: { p256dh: string; auth: string } };

/**
 * Sends one notification. "gone" means the device no longer takes them
 * (unsubscribed, permission withdrawn, expired), so stop using it.
 */
export async function sendPush(target: PushTarget, message: object): Promise<"sent" | "gone" | "failed"> {
  try {
    await sendNotification(target, JSON.stringify(message), { TTL: 60 * 60, urgency: "normal" });
    return "sent";
  } catch (error) {
    const status = error instanceof WebPushError ? error.statusCode : undefined;
    if (status === 404 || status === 410) return "gone";
    console.error("[push] send failed:", new URL(target.endpoint).host, describePushError(error));
    return "failed";
  }
}

/** A readable reason: the push service's status and reply, or the network error codes (a failed
 * connection is an AggregateError with an empty message, which used to log nothing). */
export function describePushError(error: unknown): string {
  if (error instanceof WebPushError) return `${error.statusCode} ${String(error.body ?? "").slice(0, 200)}`.trim();
  if (error instanceof AggregateError) {
    const codes = [...new Set(error.errors.map((e) => (e as { code?: string })?.code ?? String(e)))];
    return `network: ${codes.join(", ")}`;
  }
  const code = (error as { code?: string })?.code;
  const message = error instanceof Error ? error.message : String(error);
  return [code, message].filter(Boolean).join(" ") || "unknown error";
}

let vapidReady = false;
/** Gets web-push ready to send, once. False when VAPID keys are missing. */
export function ensureVapid() {
  if (vapidReady) return true;
  const config = vapidConfig();
  if (!config) return false;
  setVapidDetails(config.subject, config.publicKey, config.privateKey);
  vapidReady = true;
  return true;
}

type Subscription = Awaited<ReturnType<typeof listActiveSubscriptions>>[number];

/** Sends one notification of a kind, counts it, and stops using a device that's gone. */
async function deliver(subscription: Subscription, kind: string, message: object): Promise<"sent" | "gone" | "failed"> {
  const result = await sendPush({ endpoint: subscription.endpoint, keys: subscription.keys }, message);
  // Counted for Admin → Analytics (sent, failures); who and which kind, never what it said.
  const userId = ObjectId.isValid(subscription.userId) ? new ObjectId(subscription.userId) : null;
  await recordServerEvent(result === "sent" ? "notification_sent" : "notification_failed", { userId }, result === "sent" ? { kind } : { kind, reason: result });
  if (result === "gone") await deactivateSubscription(subscription.endpoint);
  return result;
}

/**
 * Every minute: each device's due notifications, kind by kind (the main
 * switch and each kind's own switch decide, reminders.ts kindOn). Each is
 * claimed before it's sent, so it goes once even with two servers; a
 * passing failure gives the claim back for the next minute.
 */
export async function sendDueReminders(now = new Date()) {
  let sent = 0;
  let failed = 0;
  const count = (result: "sent" | "gone" | "failed") => (result === "sent" ? (sent += 1) : (failed += 1));
  for (const subscription of await listActiveSubscriptions()) {
    if (subscription.enabled === false) continue;
    const details = subscription.details === true;

    // The Practice path's reminder, at the time chosen for the path.
    if (kindOn(subscription, "practice") && subscription.pathId && subscription.reminderTime) {
      const schedule = { reminderTime: subscription.reminderTime, timezone: subscription.timezone, lastSentLocalDate: subscription.lastSentLocalDate };
      const localDate = dueLocalDate(schedule, now);
      if (localDate && (await claimReminder(subscription.endpoint, localDate))) {
        const result = await deliver(subscription, "practice", reminderMessage(subscription.pathId, localDate, subscription.task, details));
        count(result);
        if (result === "failed") await releaseReminder(subscription.endpoint, localDate, subscription.lastSentLocalDate);
        if (result === "gone") continue;
      }
    }

    // Daily calm (stored as "gentle"), and the evening check in.
    for (const kind of ["gentle", "evening"] as const) {
      if (!kindOn(subscription, kind)) continue;
      const time = kind === "gentle" ? (subscription.gentleTime ?? DEFAULT_GENTLE_TIME) : (subscription.eveningTime ?? DEFAULT_EVENING_TIME);
      // Quiet hours: daily calm never goes out before 07:00 or after 22:30, whatever an older setting says.
      if (kind === "gentle" && !isCalmTime(time)) continue;
      // A routine within the hour says enough: daily calm stays quiet then.
      if (kind === "gentle" && kindOn(subscription, "routine") && routineNearCalm(subscription.routines, time)) continue;
      const localDate = dueLocalDate({ reminderTime: time, timezone: subscription.timezone, lastSentLocalDate: subscription.sentOn?.[kind] }, now);
      if (!localDate) continue;
      if (kind === "gentle" && !calmDayDue(subscription.calmDays, localDate)) continue;
      if (!(await claimDaily(subscription.endpoint, kind, localDate))) continue;
      const line = kind === "gentle" ? calmLineIndex(localDate, subscription.calmSent) : -1;
      const result = await deliver(subscription, kind, kind === "gentle" ? calmMessage(localDate, line) : eveningMessage(localDate));
      count(result);
      if (result === "failed") await releaseDaily(subscription.endpoint, kind, localDate);
      if (result === "sent" && kind === "gentle") await recordCalmLine(subscription.endpoint, line, localDate);
    }

    // Daily routines: each at its own time, once a local day; a tap opens its Pause.
    if (kindOn(subscription, "routine")) {
      for (const id of ROUTINE_IDS) {
        const time = subscription.routines?.[id];
        if (!time) continue;
        const kind = `routine-${id}` as const;
        const localDate = dueLocalDate({ reminderTime: time, timezone: subscription.timezone, lastSentLocalDate: subscription.sentOn?.[kind] }, now);
        if (!localDate || !(await claimDaily(subscription.endpoint, kind, localDate))) continue;
        const result = await deliver(subscription, "routine", routineMessage(id, localDate));
        count(result);
        if (result === "failed") await releaseDaily(subscription.endpoint, kind, localDate);
        if (result === "gone") break;
      }
    }

    // Moments planned in Coming up: 15 minutes before, while it's still ahead.
    if (kindOn(subscription, "moments")) {
      for (const moment of subscription.plannedMoments ?? []) {
        const lead = moment.at.getTime() - MOMENT_LEAD_MINUTES * 60 * 1000;
        if (moment.sent || now.getTime() < lead || now.getTime() >= moment.at.getTime()) continue;
        if (!(await claimPlannedMoment(subscription.endpoint, moment.id))) continue;
        count(await deliver(subscription, "moments", plannedMomentMessage(moment, details)));
      }
    }
  }
  return { sent, failed };
}

/** The Pass ending (pass-reminders.ts): to every device of the account that has that kind on. */
export async function pushPassEnding(userId: string, daysLeft: number, endsOn: string, fromInvite = false) {
  if (!ensureVapid()) return 0;
  let sent = 0;
  for (const subscription of await listActiveSubscriptionsFor([userId])) {
    if (!kindOn(subscription, "pass")) continue;
    if ((await deliver(subscription, "pass", passEndingMessage(daysLeft, endsOn, fromInvite))) === "sent") sent += 1;
  }
  return sent;
}

export function startReminderScheduler() {
  if (!ensureVapid()) {
    console.log("[reminders] off: set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY to send notifications.");
    return;
  }
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const { sent, failed } = await sendDueReminders();
      if (sent || failed) console.log(`[reminders] sent ${sent}, failed ${failed}`);
    } catch (error) {
      console.error("[reminders] tick failed:", error instanceof Error ? error.message : error);
    } finally {
      running = false;
    }
  };
  void tick();
  setInterval(tick, TICK_MS).unref();
  console.log("[reminders] on");
}
