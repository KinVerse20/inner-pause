import { createHash } from "node:crypto";

import type { Collection, ObjectId } from "mongodb";

import { getDb } from "./mongo";

// Keeps the one free Pause to one per person, within reason: a second
// account on the same device, or on the same email written another way
// (a.b+x@gmail.com is ab@gmail.com), doesn't get another. Nothing here
// identifies a person beyond what the account already holds: the device id
// is a random string the app makes and keeps on the device, and the email is
// kept only as a one-way hash, so the record says nothing readable even after
// the account is deleted (it stays, or deleting and signing up again would
// give a new free Pause).

/** How long a device's free Pause blocks another account on it. */
const DEVICE_WINDOW_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

interface FreePauseClaim {
  userId: ObjectId;
  /** sha256 of emailKeyOf(email). */
  emailHash: string;
  /** "" when the app didn't send one. */
  deviceId: string;
  at: Date;
}

let indexesReady = false;

async function claimsCollection(): Promise<Collection<FreePauseClaim>> {
  const claims = (await getDb()).collection<FreePauseClaim>("free_pause_claims");
  if (!indexesReady) {
    await claims.createIndex({ emailHash: 1 });
    await claims.createIndex({ deviceId: 1, at: -1 });
    await claims.createIndex({ userId: 1 }, { unique: true });
    indexesReady = true;
  }
  return claims;
}

const GMAIL_DOMAINS = new Set(["gmail.com", "googlemail.com"]);

/**
 * One key per mailbox: lower case, without a +tag, and for Gmail (which
 * ignores dots) without dots, on gmail.com.
 */
export function emailKeyOf(email: string) {
  const [local = "", domain = ""] = email.trim().toLowerCase().split("@");
  const base = local.split("+")[0];
  if (GMAIL_DOMAINS.has(domain)) return `${base.replace(/\./g, "")}@gmail.com`;
  return `${base}@${domain}`;
}

/** A device id from the app: a short random string, or "" when missing or odd. */
export function deviceIdField(value: unknown) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(value) ? value : "";
}

/**
 * Records this account's free Pause, unless another account already had one
 * on this email or (in the last DEVICE_WINDOW_DAYS) this device. Returns why
 * it's refused, or null when it's this account's to use.
 */
export async function claimFreePauseFor(input: { userId: ObjectId; email: string; deviceId: string; now: Date }): Promise<"device" | "email" | null> {
  const claims = await claimsCollection();
  const emailHash = createHash("sha256").update(emailKeyOf(input.email)).digest("hex");
  const other = { userId: { $ne: input.userId } };
  if (await claims.findOne({ ...other, emailHash })) return "email";
  if (input.deviceId) {
    const since = new Date(input.now.getTime() - DEVICE_WINDOW_DAYS * DAY_MS);
    if (await claims.findOne({ ...other, deviceId: input.deviceId, at: { $gte: since } })) return "device";
  }
  await claims.updateOne(
    { userId: input.userId },
    { $setOnInsert: { userId: input.userId, emailHash, deviceId: input.deviceId, at: input.now } },
    { upsert: true },
  );
  return null;
}

/** Forgets an account's claim (an admin gave its free Pause back). */
export async function releaseFreePauseClaim(userId: ObjectId) {
  await (await claimsCollection()).deleteOne({ userId });
}
