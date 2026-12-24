import { createHmac, timingSafeEqual } from "node:crypto";

import { adminEmails } from "./admin/admins";
import {
  FREE_PAUSE_KINDS,
  FREE_PAUSE_RETRY_HOURS,
  freeSlotFor,
  PASS_DURATION_DAYS,
  TRIAL_DAYS,
  trialIsOpen,
  type FreeKindState,
  type FreePauseKind,
  type PassState,
  type TrialState,
} from "@inner-pause/shared";
import { ObjectId, type Collection } from "mongodb";

import { getDb, usersCollection, type UserDocument } from "./mongo";
import { claimFreePauseFor } from "./free-pause-guard";
import { isEmailVerified } from "./email-verification";
import { recordServerEvent } from "./events-store";
import { sendMetaEvent } from "./meta";
import { passPrice } from "./pass-price";

// The Inner Pause Pass: one Razorpay payment for a year, held on the user's
// account (docs/COMMERCIAL_PLAN.md C1). Paying again while it's still on
// adds the year to its end date, so buying early never loses days. Passes
// bought earlier for life still read as they were. Payments are confirmed on the
// server — by the checkout's signature (/api/pass/verify) and by Razorpay's
// webhook, whichever arrives first — never by the browser alone.
//
// Configured with RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET (and
// RAZORPAY_WEBHOOK_SECRET for the webhook). Use rzp_test_ keys to try it
// without real money.

/** What one Pass costs now, in paise (the admin sets it: Admin → Pricing). */
export const passAmountPaise = async () => (await passPrice()).priceInr * 100;

export function razorpayConfigured() {
  return Boolean(process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim());
}

export const razorpayKeyId = () => process.env.RAZORPAY_KEY_ID?.trim() ?? "";

const DAY_MS = 24 * 60 * 60 * 1000;

export type PassFields = Pick<UserDocument, "passExpiresAt" | "passLifetime" | "trialStartedAt" | "trialPlan" | "freePause" | "freeKinds"> & { email?: string };

/** When a trial started at `startedAt` ends. */
export const trialEndsAt = (startedAt: Date) => new Date(startedAt.getTime() + TRIAL_DAYS * DAY_MS);

/**
 * The free trial. Accounts made since 14 Dec get one free Pause; older ones
 * keep TRIAL_DAYS of everything from their first Pause (trialPlan "days").
 */
export function trialOf(user: PassFields): TrialState {
  if (user.trialPlan === "days") {
    const startedAt = user.trialStartedAt ?? null;
    return {
      kind: "days",
      days: TRIAL_DAYS,
      startedAt: startedAt ? startedAt.toISOString() : null,
      endsAt: startedAt ? trialEndsAt(startedAt).toISOString() : null,
      pauseId: null,
      completedAt: null,
      attemptsLeft: 0,
      blocked: false,
    };
  }
  const legacy = user.freePause;
  const free: Record<FreePauseKind, FreeKindState | null> = { sleep: null, calm: null };
  for (const kind of FREE_PAUSE_KINDS) {
    const record = user.freeKinds?.[kind];
    if (record) free[kind] = { pauseId: record.pauseId, startedAt: record.startedAt.toISOString(), countedAt: record.countedAt ? record.countedAt.toISOString() : null };
    // Before 16 Dec the trial was one free Pause: listened to the end, both are used.
    else if (legacy?.completedAt) free[kind] = { pauseId: legacy.pauseId, startedAt: legacy.startedAt.toISOString(), countedAt: legacy.completedAt.toISOString() };
  }
  const states = FREE_PAUSE_KINDS.map((kind) => free[kind]).filter((state): state is FreeKindState => Boolean(state));
  const counted = states.map((state) => state.countedAt).filter((at): at is string => Boolean(at));
  const latest = [...states].sort((x, y) => y.startedAt.localeCompare(x.startedAt))[0];
  return {
    kind: "pause",
    days: 0,
    startedAt: states.map((state) => state.startedAt).sort()[0] ?? null,
    endsAt: null,
    pauseId: latest?.pauseId ?? null,
    // Used up once both are counted.
    completedAt: counted.length === FREE_PAUSE_KINDS.length ? counted.sort().at(-1)! : null,
    attemptsLeft: 0,
    blocked: Boolean(legacy?.blocked),
    free,
  };
}

const RETRY_MS = FREE_PAUSE_RETRY_HOURS * 60 * 60 * 1000;

/** Whether the trial can still be used (shared/src/brand.ts trialIsOpen). */
export const trialOpen = trialIsOpen;

export function passStateOf(user: PassFields): PassState {
  const trial = trialOf(user);
  // The founder's accounts (ADMIN_EMAILS) have everything, without buying.
  if (user.email && adminEmails().includes(user.email.toLowerCase())) return { status: "active", lifetime: true, expiresAt: null, trial };
  if (user.passLifetime) return { status: "active", lifetime: true, expiresAt: null, trial };
  if (!user.passExpiresAt) return { status: "none", lifetime: false, expiresAt: null, trial };
  return {
    status: user.passExpiresAt.getTime() > Date.now() ? "active" : "expired",
    lifetime: false,
    expiresAt: user.passExpiresAt.toISOString(),
    trial,
  };
}

/**
 * The end date after adding `days` to a Pass: from its current end date while
 * it's still on, otherwise from now.
 */
export function extendedExpiry(current: Date | undefined, days: number, now = new Date()) {
  const from = current && current.getTime() > now.getTime() ? current.getTime() : now.getTime();
  return new Date(from + days * DAY_MS);
}

/** Adds `days` to a user's Pass (a purchase, or a reward). Returns the new end date. */
export async function extendPass(userId: ObjectId, days: number) {
  const users = await usersCollection();
  const user = await users.findOne({ _id: userId });
  if (!user) return null;
  const passExpiresAt = extendedExpiry(user.passExpiresAt, days);
  await users.updateOne(
    { _id: userId },
    { $set: { passExpiresAt, passActivatedAt: user.passActivatedAt ?? new Date(), updatedAt: new Date() }, $unset: { passReminderSentFor: "", passReminderDays: "" } },
  );
  return passExpiresAt;
}

interface PassOrderDocument {
  /** Razorpay's order id. */
  _id: string;
  /** Cleared (null) if the account is deleted; the payment record stays. */
  userId: string | null;
  amount: number;
  currency: "INR";
  status: "created" | "paid";
  paymentId?: string;
  createdAt: Date;
  paidAt?: Date;
}

async function ordersCollection(): Promise<Collection<PassOrderDocument>> {
  return (await getDb()).collection<PassOrderDocument>("pass_orders");
}

// Overridable so tests can stand in for Razorpay.
const apiBase = () => (process.env.RAZORPAY_API_BASE ?? "https://api.razorpay.com").replace(/\/$/, "");

/** Creates a Razorpay order for one Pass and records it against the user. */
export async function createPassOrder(userId: string) {
  const amount = await passAmountPaise();
  const credentials = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64");
  const response = await fetch(`${apiBase()}/v1/orders`, {
    method: "POST",
    headers: { Authorization: `Basic ${credentials}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      amount,
      currency: "INR",
      receipt: `pass-${Date.now()}`,
      notes: { userId, product: "inner-pause-pass" },
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Razorpay couldn't create the order (HTTP ${response.status}).`);
  const order = (await response.json()) as { id?: string };
  if (!order.id) throw new Error("Razorpay returned no order id.");
  await (await ordersCollection()).insertOne({
    _id: order.id,
    userId,
    amount,
    currency: "INR",
    status: "created",
    createdAt: new Date(),
  });
  return { orderId: order.id, amount, currency: "INR" as const };
}

const hmacHex = (secret: string, data: string) => createHmac("sha256", secret).update(data).digest("hex");

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Razorpay Checkout's proof of payment: HMAC-SHA256 of "order|payment" with the key secret. */
export function isValidPaymentSignature(orderId: string, paymentId: string, signature: string) {
  const secret = process.env.RAZORPAY_KEY_SECRET?.trim();
  return Boolean(secret) && safeEqual(hmacHex(secret!, `${orderId}|${paymentId}`), signature);
}

/** A webhook is genuine if its body, signed with the webhook secret, matches the header. */
export function isValidWebhookSignature(rawBody: string, signature: string) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  return Boolean(secret) && safeEqual(hmacHex(secret!, rawBody), signature);
}

/**
 * Marks an order paid and gives its user a year of Pass, once per order,
 * however many times it is reported (checkout and webhook both do).
 * Returns the user's Pass, or null for an unknown order (or another user's).
 */
export async function completePassOrder(orderId: string, paymentId: string, expectedUserId?: string): Promise<PassState | null> {
  const orders = await ordersCollection();
  const order = await orders.findOne({ _id: orderId });
  if (!order || (expectedUserId !== undefined && order.userId !== expectedUserId)) return null;

  const users = await usersCollection();
  const userId = order.userId && ObjectId.isValid(order.userId) ? new ObjectId(order.userId) : null;
  // Only the first report gets to move the order from created to paid.
  const claimed = await orders.findOneAndUpdate({ _id: orderId, status: "created" }, { $set: { status: "paid", paymentId, paidAt: new Date() } });
  const buyer = userId ? await users.findOne({ _id: userId }) : null;
  if (claimed && userId) {
    await extendPass(userId, PASS_DURATION_DAYS);
    // Counted once per order (only the first report claims it): a renewal
    // when they had a Pass before. Meta gets Purchase with the id the
    // browser's Pixel uses too (purchase-<order>), if they allowed it.
    const value = order.amount / 100;
    await recordServerEvent("purchase", { userId }, { value, kind: buyer?.passActivatedAt ? "renewal" : "new" });
    if (buyer) {
      await sendMetaEvent({
        event: "Purchase",
        eventId: `purchase-${orderId}`,
        user: { id: userId.toString(), email: buyer.email, marketingConsent: buyer.marketingConsent, signupSource: buyer.signupSource },
        money: { value, currency: "INR" },
        sourceUrl: `${(process.env.APP_URL ?? "https://theinnerpause.com").replace(/\/$/, "")}/profile/pass`,
      });
    }
  }
  const user = userId ? await users.findOne({ _id: userId }) : null;
  return user ? passStateOf(user) : passStateOf({});
}

/** Keeps payment records when an account is deleted, without the link to it. */
export async function detachOrdersFromUser(userId: string) {
  await (await ordersCollection()).updateMany({ userId }, { $set: { userId: null } });
}

/**
 * Starts the free trial with the first Pause (C2), in one atomic update so
 * two devices can't both start it at different times. An active Pass doesn't
 * use the trial. Returns the user's Pass and whether a Pause may play: false
 * once the trial is used.
 *
 * "days" accounts: the first Pause starts the days. "pause" accounts: see
 * startFreePause.
 */
export async function startTrial(
  userId: ObjectId,
  pauseId = "",
  deviceId = "",
  now = new Date(),
  kind: FreePauseKind | null = null,
): Promise<{ pass: PassState; allowed: boolean; reason?: FreePauseRefusal } | null> {
  const users = await usersCollection();
  const user = await users.findOne({ _id: userId });
  if (!user) return null;
  const before = passStateOf(user);
  if (before.status === "active") return { pass: before, allowed: true };
  // The free Pause waits for the email to be confirmed (email-verification.ts).
  if (user.trialPlan !== "days" && !isEmailVerified(user)) return { pass: before, allowed: false, reason: "verify-email" };
  if (user.trialPlan !== "days") return startFreePause(user, pauseId, deviceId, now, kind);
  if (!user.trialStartedAt) {
    await users.updateOne({ _id: userId, trialStartedAt: { $exists: false } }, { $set: { trialStartedAt: now, updatedAt: now } });
  }
  const after = await users.findOne({ _id: userId });
  const pass = passStateOf(after ?? user);
  return { pass, allowed: pass.status === "active" || trialOpen(pass.trial, now.getTime()) };
}

/** Why a free Pause couldn't start. */
export type FreePauseRefusal = "used" | "device" | "email" | "attempts" | "verify-email" | "not-free";

/**
 * Starts (or restarts) a free Pause: any two Pauses (23 Dec 2026; one
 * Sleep and one Calm from 16 Dec), each used once it has played
 * FREE_PAUSE_COUNT_SECONDS (countFreePause). Every step is a single conditional update, so two taps,
 * tabs or devices at once can't both get past the limit.
 *
 * - The first free start claims the trial for this account (unless this
 *   device or this email, minus dots and +tags, already had one on another
 *   account): then it's refused for good.
 * - Before a slot is counted, another Pause may take it (freeSlotFor).
 * - Once counted, only that Pause may carry on, within FREE_PAUSE_RETRY_HOURS
 *   (a closed tab, a phone call), to finish it.
 */
async function startFreePause(
  user: UserDocument & { _id: ObjectId },
  pauseIdInput: string,
  deviceId: string,
  now: Date,
  requested: FreePauseKind | null,
): Promise<{ pass: PassState; allowed: boolean; reason?: FreePauseRefusal }> {
  const users = await usersCollection();
  const pauseId = pauseIdInput || "unnamed";
  const answer = async (allowed: boolean, reason?: FreePauseRefusal) => {
    const fresh = (await users.findOne({ _id: user._id })) ?? user;
    return { pass: passStateOf(fresh), allowed, ...(reason ? { reason } : {}) };
  };

  const legacy = user.freePause;
  if (legacy?.blocked) return answer(false, legacy.blocked);
  // Any two Pauses since 23 Dec: the server picks the slot (`requested` is what older apps send, ignored).
  void requested;
  const kind = freeSlotFor(trialOf(user), pauseId);
  if (!kind) return answer(false, "used");
  if (legacy?.completedAt && !user.freeKinds?.[kind]) return answer(false, "used");

  // The first free Pause on this account: one trial per device and email.
  if (!user.freeKinds && !legacy) {
    const blocked = user.freePauseGranted ? null : await claimFreePauseFor({ userId: user._id, email: user.email, deviceId, now });
    if (blocked) {
      await users.updateOne({ _id: user._id, freePause: { $exists: false } }, { $set: { freePause: { pauseId, startedAt: now, attempts: 0, blocked }, updatedAt: now } });
      return answer(false, blocked);
    }
  }

  const current = user.freeKinds?.[kind];
  if (current?.countedAt) {
    return current.pauseId === pauseId && current.startedAt.getTime() + RETRY_MS > now.getTime() ? answer(true) : answer(false, "used");
  }
  if (current?.pauseId === pauseId) return answer(true);
  // Not counted yet: this Pause becomes the free one of its kind.
  const field = `freeKinds.${kind}`;
  const set = await users.updateOne(
    { _id: user._id, [`${field}.countedAt`]: { $exists: false } },
    { $set: { [field]: { pauseId, startedAt: now }, updatedAt: now } },
  );
  if (set.modifiedCount === 1) {
    await recordServerEvent("free_pause_started", { userId: user._id }, { kind });
    return answer(true);
  }
  // Counted in the meantime (another tab): decide again on what it saved.
  const fresh = await users.findOne({ _id: user._id });
  return fresh ? startFreePause(fresh, pauseIdInput, deviceId, now, requested) : answer(false, "used");
}

/**
 * A free Pause has played FREE_PAUSE_COUNT_SECONDS: that kind is used from
 * now on (the Pause itself may still be finished). Only the Pause that is
 * the free one of its kind counts. Returns the user's Pass.
 */
export async function countFreePause(userId: ObjectId, kind: FreePauseKind, pauseIdInput: string, now = new Date()) {
  const users = await usersCollection();
  const pauseId = pauseIdInput || "unnamed";
  const field = `freeKinds.${kind}`;
  const done = await users.updateOne(
    { _id: userId, [`${field}.pauseId`]: pauseId, [`${field}.countedAt`]: { $exists: false } },
    { $set: { [`${field}.countedAt`]: now, updatedAt: now } },
  );
  if (done.modifiedCount === 1) await recordServerEvent("free_pause_completed", { userId }, { kind });
  const user = await users.findOne({ _id: userId });
  return user ? passStateOf(user) : null;
}

/** Older app versions report the free Pause at its end: counted for whichever kind it is. */
export async function completeFreePause(userId: ObjectId, pauseIdInput: string, now = new Date()) {
  const users = await usersCollection();
  const user = await users.findOne({ _id: userId });
  if (!user) return null;
  const kind = FREE_PAUSE_KINDS.find((item) => user.freeKinds?.[item]?.pauseId === (pauseIdInput || "unnamed"));
  return kind ? countFreePause(userId, kind, pauseIdInput, now) : passStateOf(user);
}

/** A user's most recent paid Pass order (for a refund), or null. */
export async function latestPaidOrder(userId: string) {
  return (await ordersCollection()).find({ userId, status: "paid" }).sort({ paidAt: -1 }).limit(1).next();
}

/** A paid order by its Razorpay id. */
export async function findPassOrder(orderId: string) {
  return (await ordersCollection()).findOne({ _id: orderId });
}

/**
 * Refunds a payment in full through Razorpay. Returns Razorpay's refund id.
 * Needs the live (or test) keys; throws with Razorpay's reason otherwise.
 */
export async function refundPayment(paymentId: string, amountPaise: number, notes: Record<string, string> = {}) {
  const credentials = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64");
  const response = await fetch(`${apiBase()}/v1/payments/${encodeURIComponent(paymentId)}/refund`, {
    method: "POST",
    headers: { Authorization: `Basic ${credentials}`, "Content-Type": "application/json" },
    body: JSON.stringify({ amount: amountPaise, speed: "normal", notes }),
    signal: AbortSignal.timeout(20000),
  });
  const body = (await response.json().catch(() => ({}))) as { id?: string; error?: { description?: string } };
  if (!response.ok || !body.id) throw new Error(body.error?.description ?? `Razorpay couldn't refund it (HTTP ${response.status}).`);
  return body.id;
}

/** Ends a user's Pass now (after a refund). */
export async function endPass(userId: ObjectId, now = new Date()) {
  await (await usersCollection()).updateOne({ _id: userId }, { $set: { passExpiresAt: now, updatedAt: now }, $unset: { passLifetime: "" } });
}
