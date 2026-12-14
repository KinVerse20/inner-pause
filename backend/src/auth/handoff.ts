import { randomBytes } from "node:crypto";

import type { Collection, ObjectId } from "mongodb";

import { getDb } from "../mongo";
import { hashResetToken } from "./session";

// A one-time sign in link, for moving to another browser on the same phone:
// out of Instagram's browser into Chrome or Safari, where Inner Pause can be
// installed. Each sessions' cookies are separate, so without it people would
// have to sign in again. The link works once, for 10 minutes, and only its
// hash is stored.

const LIFETIME_MS = 10 * 60 * 1000;

interface HandoffDocument {
  tokenHash: string;
  userId: ObjectId;
  expiresAt: Date;
}

let indexesReady = false;

async function handoffs(): Promise<Collection<HandoffDocument>> {
  const collection = (await getDb()).collection<HandoffDocument>("auth_handoffs");
  if (!indexesReady) {
    await collection.createIndex({ tokenHash: 1 }, { unique: true });
    // MongoDB removes them once expired.
    await collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    indexesReady = true;
  }
  return collection;
}

export async function createHandoff(userId: ObjectId, now = new Date()) {
  const token = randomBytes(24).toString("base64url");
  await (await handoffs()).insertOne({ tokenHash: hashResetToken(token), userId, expiresAt: new Date(now.getTime() + LIFETIME_MS) });
  return token;
}

/** The account a link signs in to, once: used or expired links give null. */
export async function redeemHandoff(token: string, now = new Date()) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const found = await (await handoffs()).findOneAndDelete({ tokenHash: hashResetToken(token) });
  if (!found || found.expiresAt.getTime() <= now.getTime()) return null;
  return found.userId;
}
