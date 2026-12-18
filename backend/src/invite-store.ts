import { randomInt } from "node:crypto";

import type { Collection, ObjectId } from "mongodb";

import { getDb, usersCollection } from "./mongo";
import { extendPass, passStateOf } from "./pass-store";

// Invite links (founder, 18 Dec 2026): theinnerpause.com/invite/<CODE>
// gives full access for a few days (7 by default) to a set number of people
// (10 by default). One invite per account, ever. Someone who already has the
// Pass doesn't use up a place. When the days end, the account is back on the
// normal trial: its free Sleep and Calm Pauses weren't used meanwhile (the
// app doesn't count free Pauses while the Pass is on).

export const DEFAULT_INVITE_DAYS = 7;
export const DEFAULT_INVITE_PLACES = 10;
const MAX_INVITE_DAYS = 90;
const MAX_INVITE_PLACES = 1000;

export interface InviteUse {
  userId: ObjectId;
  email: string;
  at: Date;
  until: Date;
}

export interface InviteDocument {
  _id: ObjectId;
  /** Upper case letters and digits, as it appears in the link. */
  code: string;
  /** Who it's for, for the admin only ("College friends"). */
  label: string;
  days: number;
  places: number;
  uses: InviteUse[];
  /** No new places after this. Null: no end date. */
  endsAt: Date | null;
  /** Ended early from Admin. */
  endedAt?: Date;
  createdAt: Date;
  createdBy: string;
}

export type InviteStatus = "open" | "full" | "ended" | "unknown";

export async function invitesCollection(): Promise<Collection<InviteDocument>> {
  const collection = (await getDb()).collection<InviteDocument>("invites");
  await collection.createIndex({ code: 1 }, { unique: true });
  return collection;
}

/** As typed or linked: trimmed, upper case, letters and digits only. */
export function normaliseCode(raw: unknown) {
  return typeof raw === "string" ? raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 24) : "";
}

// No 0/O or 1/I, so a code read out loud or typed is never ambiguous.
const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newCode(length = 8) {
  return Array.from({ length }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join("");
}

export function inviteStatus(invite: Pick<InviteDocument, "uses" | "places" | "endsAt" | "endedAt"> | null, now = new Date()): InviteStatus {
  if (!invite) return "unknown";
  if (invite.endedAt || (invite.endsAt && invite.endsAt.getTime() <= now.getTime())) return "ended";
  return invite.uses.length >= invite.places ? "full" : "open";
}

export function checkInviteInput(body: Record<string, unknown>): { ok: true; value: { code: string; label: string; days: number; places: number; endsAt: Date | null } } | { ok: false; error: string } {
  const whole = (value: unknown, min: number, max: number) => typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
  const days = body.days ?? DEFAULT_INVITE_DAYS;
  const places = body.places ?? DEFAULT_INVITE_PLACES;
  if (!whole(days, 1, MAX_INVITE_DAYS)) return { ok: false, error: `Days of access: 1 to ${MAX_INVITE_DAYS}.` };
  if (!whole(places, 1, MAX_INVITE_PLACES)) return { ok: false, error: `Places: 1 to ${MAX_INVITE_PLACES}.` };
  const code = body.code === undefined || body.code === "" ? newCode() : normaliseCode(body.code);
  if (code.length < 4) return { ok: false, error: "The code needs at least 4 letters or numbers." };
  let endsAt: Date | null = null;
  if (body.endsAt) {
    endsAt = new Date(String(body.endsAt));
    if (Number.isNaN(endsAt.getTime())) return { ok: false, error: "That end date isn't a date." };
    if (endsAt.getTime() <= Date.now()) return { ok: false, error: "The end date has to be in the future." };
  }
  const label = typeof body.label === "string" ? body.label.trim().slice(0, 80) : "";
  return { ok: true, value: { code, label, days: days as number, places: places as number, endsAt } };
}

export type ClaimResult =
  | { status: "claimed"; until: Date; days: number }
  | { status: "has-pass" | "already-used" | "full" | "ended" | "unknown" };

/**
 * Gives `user` the invite's days, if there's a place left and they haven't
 * used an invite before. Both are claimed atomically, so two people taking
 * the last place, or one person on two phones, never get more than allowed.
 */
export async function claimInvite(userId: ObjectId, rawCode: unknown, now = new Date()): Promise<ClaimResult> {
  const code = normaliseCode(rawCode);
  const invites = await invitesCollection();
  const invite = code ? await invites.findOne({ code }) : null;
  const status = inviteStatus(invite, now);
  if (!invite || status === "unknown") return { status: "unknown" };

  const users = await usersCollection();
  const user = await users.findOne({ _id: userId });
  if (!user) return { status: "unknown" };
  if (user.invite) return { status: "already-used" };
  if (passStateOf(user).status === "active") return { status: "has-pass" };
  if (status !== "open") return { status };

  // 1. This account's one invite.
  const mine = await users.updateOne({ _id: userId, invite: { $exists: false } }, { $set: { invite: { code, at: now } } });
  if (mine.modifiedCount === 0) return { status: "already-used" };
  // 2. A place on the invite, if one is left.
  const placeholder = new Date(now.getTime() + invite.days * 24 * 60 * 60 * 1000);
  const place = await invites.updateOne(
    {
      _id: invite._id,
      endedAt: { $exists: false },
      $and: [{ $or: [{ endsAt: null }, { endsAt: { $gt: now } }] }, { $expr: { $lt: [{ $size: "$uses" }, "$places"] } }],
      "uses.userId": { $ne: userId },
    },
    { $push: { uses: { userId, email: user.email, at: now, until: placeholder } } },
  );
  if (place.modifiedCount === 0) {
    await users.updateOne({ _id: userId, "invite.code": code }, { $unset: { invite: "" } });
    const latest = await invites.findOne({ _id: invite._id });
    const after = inviteStatus(latest);
    return { status: after === "open" ? "full" : after };
  }
  // 3. The days. Only the 1-day "ends tomorrow" reminder goes for these, so
  // the 7-day one is marked as already sent (pass-reminders.ts).
  const until = (await extendPass(userId, invite.days))!;
  await users.updateOne({ _id: userId }, { $set: { "invite.until": until, passReminderSentFor: until, passReminderDays: 7 } });
  await invites.updateOne({ _id: invite._id, "uses.userId": userId }, { $set: { "uses.$.until": until } });
  await (await getDb()).collection("pass_grants").insertOne({ userId, days: invite.days, reason: `Invite link ${code}`, by: "invite", until, createdAt: now });
  return { status: "claimed", until, days: invite.days };
}

export const publicInvite = (invite: InviteDocument, now = new Date()) => ({
  id: invite._id.toString(),
  code: invite.code,
  label: invite.label,
  days: invite.days,
  places: invite.places,
  used: invite.uses.length,
  status: inviteStatus(invite, now),
  endsAt: invite.endsAt?.toISOString() ?? null,
  endedAt: invite.endedAt?.toISOString() ?? null,
  createdAt: invite.createdAt.toISOString(),
  uses: invite.uses.map((use) => ({ email: use.email, at: use.at.toISOString(), until: use.until.toISOString() })),
});
