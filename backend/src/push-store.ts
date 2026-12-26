import type { Collection, ObjectId } from "mongodb";

import { getDb } from "./mongo";
import type { CalmDays, NotificationKind, RoutineId } from "./reminders";

export interface PlannedMoment {
  id: string;
  /** When the moment is (UTC). */
  at: Date;
  /** What it is, as picked ("Interview or presentation"); shown only with lock-screen details on. */
  label?: string;
  sent?: boolean;
}

// Notification settings (web push), one per device: the browser's push
// endpoint is the key. Since 16 Dec 2026 a device holds the main switch and
// the five kinds (NOTIFICATION_KINDS in reminders.ts); the Practice
// reminder is one of them, present only while a path has one, so starting
// another path on the same device moves its one reminder.
export interface PushSubscriptionDocument {
  _id?: ObjectId;
  userId: string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  /** The Practice path's reminder, while a path has one. */
  pathId?: string;
  reminderTime?: string;
  timezone: string;
  /** The main switch. Missing = on (devices from before it existed). */
  enabled?: boolean;
  /** Each kind on or off. Missing = its default (KIND_DEFAULTS in reminders.ts). */
  kinds?: Partial<Record<NotificationKind, boolean>>;
  /** Daily calm's time (the kind is still stored as "gentle"), and the evening check in's. */
  gentleTime?: string;
  /** Daily calm: every day (missing) or Mon, Wed and Fri. */
  calmDays?: CalmDays;
  /** The daily calm lines this device has had (index, local date), so none repeats within 60 days. */
  calmSent?: Array<{ i: number; on: string }>;
  eveningTime?: string;
  /** Daily routines switched on, each with its time ("07:30"). Missing = that routine is off. */
  routines?: Partial<Record<RoutineId, string>>;
  /** The local date each daily kind last went out: at most one a day each. */
  sentOn?: Partial<Record<DailyKind, string>>;
  /** Moments planned in Coming up, each reminded 15 minutes before. */
  plannedMoments?: PlannedMoment[];
  /** The task the last Practice day gave, quoted by the reminder. */
  task?: string;
  /** Whether the lock screen may show the path and task. Missing = no (discreet). */
  details?: boolean;
  active: boolean;
  /** The listener's local date of the last reminder sent: at most one a day. */
  lastSentLocalDate?: string;
  createdAt: Date;
  updatedAt: Date;
}

/** What goes out at most once a local day: daily calm, the evening check in, each routine. */
export type DailyKind = "gentle" | "evening" | `routine-${RoutineId}`;

let indexesReady = false;

async function subscriptions(): Promise<Collection<PushSubscriptionDocument>> {
  const collection = (await getDb()).collection<PushSubscriptionDocument>("push_subscriptions");
  if (!indexesReady) {
    await collection.createIndex({ endpoint: 1 }, { unique: true });
    await collection.createIndex({ userId: 1 });
    await collection.createIndex({ active: 1 });
    indexesReady = true;
  }
  return collection;
}

/**
 * This device's notification settings, turned on or changed from You →
 * Notifications. Leaves its Practice reminder, if any, as it is.
 */
export async function saveDevice(
  input: Pick<PushSubscriptionDocument, "userId" | "endpoint" | "keys" | "timezone"> &
    Partial<Pick<PushSubscriptionDocument, "enabled" | "kinds" | "gentleTime" | "eveningTime" | "calmDays" | "details">>,
) {
  const now = new Date();
  const { kinds, ...rest } = input;
  const kindFields = Object.fromEntries(Object.entries(kinds ?? {}).map(([kind, on]) => [`kinds.${kind}`, on]));
  await (await subscriptions()).updateOne(
    { endpoint: input.endpoint },
    {
      $set: { ...rest, ...kindFields, active: true, updatedAt: now },
      $setOnInsert: { createdAt: now },
    },
    { upsert: true },
  );
}

/** The Practice reminder stops (a path finished, or switched off); the device's other kinds carry on. */
export async function clearPracticeReminder(userId: string, endpoint: string) {
  await (await subscriptions()).updateOne(
    { userId, endpoint },
    { $unset: { pathId: "", reminderTime: "", task: "", lastSentLocalDate: "" }, $set: { updatedAt: new Date() } },
  );
}

/** Claims today's gentle or evening notification before sending it (one per local date). */
export async function claimDaily(endpoint: string, kind: DailyKind, localDate: string) {
  const field = `sentOn.${kind}`;
  const result = await (await subscriptions()).updateOne({ endpoint, active: true, [field]: { $ne: localDate } }, { $set: { [field]: localDate } });
  return result.modifiedCount === 1;
}

/** Gives a daily claim back after a passing failure. */
export async function releaseDaily(endpoint: string, kind: DailyKind, localDate: string) {
  const field = `sentOn.${kind}`;
  await (await subscriptions()).updateOne({ endpoint, [field]: localDate }, { $unset: { [field]: "" } });
}

/** Remembers the daily calm line sent today (the last 60 kept; reminders.ts calmLineIndex skips them). */
export async function recordCalmLine(endpoint: string, index: number, localDate: string) {
  await (await subscriptions()).updateOne({ endpoint }, { $push: { calmSent: { $each: [{ i: index, on: localDate }], $slice: -60 } } });
}

/** Adds a planned Moment to this device (at most 20 ahead; past ones drop off). */
export async function addPlannedMoment(userId: string, endpoint: string, moment: PlannedMoment) {
  const collection = await subscriptions();
  const found = await collection.findOne({ userId, endpoint });
  if (!found) return false;
  const now = Date.now();
  const kept = (found.plannedMoments ?? []).filter((item) => item.at.getTime() > now - 60 * 60 * 1000).slice(-19);
  await collection.updateOne({ _id: found._id }, { $set: { plannedMoments: [...kept, moment], updatedAt: new Date() } });
  return true;
}

export async function removePlannedMoment(userId: string, endpoint: string, id: string) {
  const result = await (await subscriptions()).updateOne({ userId, endpoint }, { $pull: { plannedMoments: { id } } });
  return result.matchedCount === 1;
}

/** Claims a planned Moment's reminder before sending it. */
export async function claimPlannedMoment(endpoint: string, id: string) {
  const result = await (await subscriptions()).updateOne(
    { endpoint, active: true, plannedMoments: { $elemMatch: { id, sent: { $ne: true } } } },
    { $set: { "plannedMoments.$.sent": true } },
  );
  return result.modifiedCount === 1;
}

/** Every active device of these accounts, for account-wide notices (the Pass ending). */
export async function listActiveSubscriptionsFor(userIds: string[]) {
  return (await subscriptions()).find({ active: true, userId: { $in: userIds } }).toArray();
}

export async function saveSubscription(input: Omit<PushSubscriptionDocument, "_id" | "active" | "createdAt" | "updatedAt" | "lastSentLocalDate">) {
  const now = new Date();
  await (await subscriptions()).updateOne(
    { endpoint: input.endpoint },
    {
      $set: { ...input, active: true, updatedAt: now },
      $setOnInsert: { createdAt: now },
    },
    { upsert: true },
  );
}

/** This device's reminder, if it belongs to this account. */
export async function findSubscription(userId: string, endpoint: string) {
  return (await subscriptions()).findOne({ userId, endpoint });
}

/** Changes this device's reminder time, time zone or detail setting. */
export async function updateSubscription(
  userId: string,
  endpoint: string,
  changes: Partial<Pick<PushSubscriptionDocument, "reminderTime" | "timezone" | "details" | "enabled" | "gentleTime" | "eveningTime" | "calmDays">> & {
    kinds?: Partial<Record<NotificationKind, boolean>>;
    /** Each routine's time, or null to switch it off. */
    routines?: Partial<Record<RoutineId, string | null>>;
  },
) {
  const { kinds, routines, ...rest } = changes;
  const kindFields = Object.fromEntries(Object.entries(kinds ?? {}).map(([kind, on]) => [`kinds.${kind}`, on]));
  const routineSet = Object.fromEntries(Object.entries(routines ?? {}).filter(([, time]) => time).map(([id, time]) => [`routines.${id}`, time]));
  const routineUnset = Object.fromEntries(Object.entries(routines ?? {}).filter(([, time]) => !time).map(([id]) => [`routines.${id}`, "" as const]));
  const result = await (await subscriptions()).updateOne(
    { userId, endpoint },
    { $set: { ...rest, ...kindFields, ...routineSet, updatedAt: new Date() }, ...(Object.keys(routineUnset).length ? { $unset: routineUnset } : {}) },
  );
  return result.matchedCount === 1;
}

/**
 * The browser replaced this device's push subscription (its
 * pushsubscriptionchange event): the reminder moves to the new one.
 */
export async function moveSubscription(
  userId: string,
  oldEndpoint: string,
  next: { endpoint: string; keys: { p256dh: string; auth: string } },
) {
  const collection = await subscriptions();
  const old = await collection.findOne({ userId, endpoint: oldEndpoint });
  if (!old) return false;
  if (oldEndpoint === next.endpoint) {
    await collection.updateOne({ _id: old._id }, { $set: { keys: next.keys, active: true, updatedAt: new Date() } });
    return true;
  }
  const { _id, ...rest } = old;
  void _id;
  await collection.updateOne(
    { endpoint: next.endpoint },
    { $set: { ...rest, endpoint: next.endpoint, keys: next.keys, active: true, updatedAt: new Date() } },
    { upsert: true },
  );
  await collection.deleteOne({ _id: old._id });
  return true;
}

/** Stops this device's reminder; only its own account can. */
export async function removeSubscription(userId: string, endpoint: string) {
  await (await subscriptions()).deleteOne({ userId, endpoint });
}

export async function removeSubscriptionsForUser(userId: string) {
  await (await subscriptions()).deleteMany({ userId });
}

export async function listActiveSubscriptions() {
  return (await subscriptions()).find({ active: true }).toArray();
}

/**
 * Claims today's reminder before sending it. Only one claim per local date
 * succeeds, so a retry or a second server never sends twice.
 */
export async function claimReminder(endpoint: string, localDate: string) {
  const result = await (await subscriptions()).updateOne(
    { endpoint, active: true, lastSentLocalDate: { $ne: localDate } },
    { $set: { lastSentLocalDate: localDate } },
  );
  return result.modifiedCount === 1;
}

/** Gives a claim back after a passing failure, so the next minute can try again. */
export async function releaseReminder(endpoint: string, localDate: string, previous: string | undefined) {
  await (await subscriptions()).updateOne(
    { endpoint, lastSentLocalDate: localDate },
    previous ? { $set: { lastSentLocalDate: previous } } : { $unset: { lastSentLocalDate: "" } },
  );
}

/** The push service says this subscription is gone (404/410). */
export async function deactivateSubscription(endpoint: string) {
  await (await subscriptions()).updateOne({ endpoint }, { $set: { active: false, updatedAt: new Date() } });
}
