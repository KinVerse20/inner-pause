import { ObjectId } from "mongodb";
import { sendNotification, setVapidDetails, WebPushError } from "web-push";

import { recordServerEvent } from "./events-store";
import { claimReminder, deactivateSubscription, listActiveSubscriptions, releaseReminder } from "./push-store";
import { dueLocalDate, reminderMessage } from "./reminders";

// Sends due Practice reminders by web push, once a minute, from this same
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
    console.error("[push] send failed:", status ?? (error instanceof Error ? error.message : error));
    return "failed";
  }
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

export async function sendDueReminders(now = new Date()) {
  let sent = 0;
  let failed = 0;
  for (const subscription of await listActiveSubscriptions()) {
    const localDate = dueLocalDate(subscription, now);
    if (!localDate || !(await claimReminder(subscription.endpoint, localDate))) continue;
    const message = reminderMessage(subscription.pathId, localDate, subscription.task, subscription.details === true);
    const result = await sendPush({ endpoint: subscription.endpoint, keys: subscription.keys }, message);
    // Counted for Admin → Analytics (sent, failures); who, never what it said.
    const userId = ObjectId.isValid(subscription.userId) ? new ObjectId(subscription.userId) : null;
    await recordServerEvent(result === "sent" ? "notification_sent" : "notification_failed", { userId }, result === "sent" ? { kind: "practice" } : { kind: "practice", reason: result });
    if (result === "sent") {
      sent += 1;
    } else {
      failed += 1;
      // Gone: unsubscribed or expired on the device, so stop trying.
      // Failed: give the claim back so a later minute tries again.
      if (result === "gone") await deactivateSubscription(subscription.endpoint);
      else await releaseReminder(subscription.endpoint, localDate, subscription.lastSentLocalDate);
    }
  }
  return { sent, failed };
}

export function startReminderScheduler() {
  if (!ensureVapid()) {
    console.log("[reminders] off: set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY to send Practice reminders.");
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
