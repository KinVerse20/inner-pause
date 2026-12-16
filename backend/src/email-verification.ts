import { createHash, randomInt } from "node:crypto";

import { APP_NAME, SUPPORT_EMAIL } from "@inner-pause/shared";
import type { ObjectId } from "mongodb";

import { escapeHtml, mailerConfigured, sendMail } from "./mailer";
import { usersCollection, type UserDocument } from "./mongo";

// Confirming the email before the free Pause (founder's feedback, 15 Dec
// 2026: "I can enter any email to try the free Pause"). A new account gets a
// 6-digit code by email; the free Pause starts only once it's entered.
//
// - Only the code's hash is kept, for 15 minutes, with 5 tries.
// - Accounts made before this, and Google / Apple sign ins (the provider has
//   confirmed the email), count as confirmed.
// - Asked for only when the server can send email (SMTP set up), or in local
//   testing, where the code goes to the server log. A live server without
//   email keeps signing people up as before rather than locking them out.

export const CODE_LENGTH = 6;
export const CODE_TTL_MS = 15 * 60 * 1000;
export const CODE_ATTEMPTS = 5;
/** The wait before another code can be sent. */
export const RESEND_AFTER_MS = 30 * 1000;

const localTesting = () => process.env.LOCAL_TEST_AUTH === "true" && process.env.NODE_ENV !== "production";

/** Whether new accounts must confirm their email before the free Pause. */
export function verificationRequired() {
  return mailerConfigured() || localTesting();
}

type VerificationFields = Pick<UserDocument, "emailVerifiedAt" | "emailCodeHash" | "emailCodeExpiresAt" | "emailCodeAttempts" | "emailCodeSentAt">;

/** Confirmed, or not asked to (no email on this server). */
export function isEmailVerified(user: VerificationFields) {
  return Boolean(user.emailVerifiedAt) || !verificationRequired();
}

const hashCode = (userId: ObjectId, code: string) => createHash("sha256").update(`${userId.toString()}:${code}`).digest("hex");

export function newCode() {
  return String(randomInt(0, 10 ** CODE_LENGTH)).padStart(CODE_LENGTH, "0");
}

export type SendResult = { sent: true } | { sent: false; reason: "verified" | "wait" | "failed"; retryInSeconds?: number };

/** Makes a new code (the old one stops working) and emails it. */
export async function sendVerificationCode(user: UserDocument & { _id: ObjectId }, now = new Date()): Promise<SendResult> {
  if (user.emailVerifiedAt) return { sent: false, reason: "verified" };
  const users = await usersCollection();
  const code = newCode();
  // Claimed in one update, so two taps can't both send.
  const claimed = await users.updateOne(
    {
      _id: user._id,
      emailVerifiedAt: { $exists: false },
      $or: [{ emailCodeSentAt: { $exists: false } }, { emailCodeSentAt: { $lte: new Date(now.getTime() - RESEND_AFTER_MS) } }],
    },
    {
      $set: {
        emailCodeHash: hashCode(user._id, code),
        emailCodeExpiresAt: new Date(now.getTime() + CODE_TTL_MS),
        emailCodeAttempts: 0,
        emailCodeSentAt: now,
        updatedAt: now,
      },
    },
  );
  if (claimed.modifiedCount !== 1) {
    const fresh = await users.findOne({ _id: user._id });
    if (fresh?.emailVerifiedAt) return { sent: false, reason: "verified" };
    const waited = fresh?.emailCodeSentAt ? now.getTime() - fresh.emailCodeSentAt.getTime() : RESEND_AFTER_MS;
    return { sent: false, reason: "wait", retryInSeconds: Math.max(1, Math.ceil((RESEND_AFTER_MS - waited) / 1000)) };
  }
  if (!mailerConfigured()) {
    // Local testing only (verificationRequired): the code goes to the log.
    console.log(`[verify] email code for ${user.email}: ${code}`);
    return { sent: true };
  }
  try {
    await sendMail({
      to: user.email,
      subject: `${code} is your ${APP_NAME} code`,
      text: [
        `Your ${APP_NAME} code is ${code}.`,
        "",
        "Enter it in the app to confirm your email and start your free Pause. It works for 15 minutes.",
        "",
        "If you didn't sign up, you can ignore this email.",
        "",
        `Questions? Write to ${SUPPORT_EMAIL}.`,
      ].join("\n"),
      html: `<p>Your ${APP_NAME} code is</p>
<p style="font-size:28px;font-weight:700;letter-spacing:6px">${escapeHtml(code)}</p>
<p>Enter it in the app to confirm your email and start your free Pause. It works for 15 minutes.</p>
<p>If you didn't sign up, you can ignore this email.</p>
<p>Questions? Write to <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>.</p>`,
    });
    return { sent: true };
  } catch (error) {
    console.error("[verify] email failed:", error instanceof Error ? error.message : error);
    // Let them ask again at once.
    await users.updateOne({ _id: user._id }, { $unset: { emailCodeSentAt: "" } });
    return { sent: false, reason: "failed" };
  }
}

export type CheckResult = "verified" | "wrong" | "expired" | "attempts" | "none";

/** Checks a code; the right one confirms the email. */
export async function checkVerificationCode(user: UserDocument & { _id: ObjectId }, input: string, now = new Date()): Promise<CheckResult> {
  if (user.emailVerifiedAt) return "verified";
  const code = input.replace(/\D/g, "");
  if (!user.emailCodeHash || !user.emailCodeExpiresAt) return "none";
  if (user.emailCodeExpiresAt.getTime() <= now.getTime()) return "expired";
  const users = await usersCollection();
  // Count the try first, in one update, so parallel guesses can't skip the limit.
  const counted = await users.findOneAndUpdate(
    { _id: user._id, emailVerifiedAt: { $exists: false }, emailCodeAttempts: { $lt: CODE_ATTEMPTS } },
    { $inc: { emailCodeAttempts: 1 } },
    { returnDocument: "after" },
  );
  if (!counted) return "attempts";
  if (code.length !== CODE_LENGTH || counted.emailCodeHash !== hashCode(user._id, code)) {
    return (counted.emailCodeAttempts ?? 0) >= CODE_ATTEMPTS ? "attempts" : "wrong";
  }
  await users.updateOne(
    { _id: user._id },
    { $set: { emailVerifiedAt: now, updatedAt: now }, $unset: { emailCodeHash: "", emailCodeExpiresAt: "", emailCodeAttempts: "" } },
  );
  return "verified";
}

/** Google / Apple confirmed this email: mark it so, once. */
export async function markEmailVerified(userId: ObjectId, now = new Date()) {
  const users = await usersCollection();
  await users.updateOne({ _id: userId, emailVerifiedAt: { $exists: false } }, { $set: { emailVerifiedAt: now } });
}
