import { adminEmails } from "../admin/admins";
import { SUPPORT_EMAIL } from "@inner-pause/shared";
import { Hono } from "hono";

import { randomBytes } from "node:crypto";

import { LOCAL_TEST_EMAIL, LOCAL_TEST_NAME, localTestAuthEnabled } from "../auth/local-test";
import { createHandoff, redeemHandoff } from "../auth/handoff";
import { providerConfigured, verifyIdToken, type Provider } from "../auth/oidc";
import { hashPassword, verifyPassword } from "../auth/password";
import { clearSession, createResetToken, getVerifiedSession, writeSession } from "../auth/session";
import {
  createUser,
  deleteUser,
  findUserByEmail,
  findUserById,
  findUserByResetToken,
  normalizeEmail,
  setResetToken,
  toPublicUser,
  updateUserPassword,
} from "../auth/users";
import { invalidBody, readJsonObject, stringField } from "../http";
import { mailerConfigured, sendPasswordResetEmail } from "../mailer";
import { checkVerificationCode, isEmailVerified, markEmailVerified, sendVerificationCode, verificationRequired } from "../email-verification";
import type { UserDocument } from "../mongo";
import { detachBugReportsFromUser } from "../bug-store";
import { detachOrdersFromUser, passStateOf, type PassFields } from "../pass-store";
import { refundsCollection } from "../refund-store";
import { deleteAllEntries } from "../journal-store";
import { removeSubscriptionsForUser } from "../push-store";
import { clearEvents, countRecent, recordEvent } from "../rate-limit";
import { clientIp } from "../client-ip";
import { cleanContext, recordServerEvent } from "../events-store";
import { funnelSessionOf, recordFunnelStep } from "../funnel-store";
import { sendMetaEvent } from "../meta";
import { ObjectId } from "mongodb";

export const authRoutes = new Hono();

const MAX_EMAIL_LENGTH = 254;
const MAX_NAME_LENGTH = 80;
// bcrypt only uses a password's first 72 bytes; a cap keeps hashing cheap.
const MAX_PASSWORD_LENGTH = 128;

// Passwords are taken as typed (never trimmed: spaces can be intentional).
const passwordField = (value: unknown) => (typeof value === "string" ? value : "");

// The Pass comes from the account record, so it follows the user anywhere.
function withAccount<T extends { email: string }>(user: T, record: PassFields & Parameters<typeof isEmailVerified>[0]) {
  // admin: the app shows these accounts a link to /admin (the API still checks every call).
  return { ...user, pass: passStateOf(record), emailVerified: isEmailVerified(record), admin: adminEmails().includes(user.email.toLowerCase()) };
}

// Wrong passwords per account before sign-in pauses, and for how long.
const LOGIN_FAILURE_LIMIT = 10;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
// Email codes per account per hour.
const VERIFY_EMAIL_LIMIT = 6;
const VERIFY_WINDOW_MS = 60 * 60 * 1000;
// Reset emails per address per hour.
const RESET_EMAIL_LIMIT = 3;
const RESET_WINDOW_MS = 60 * 60 * 1000;

const isDuplicateKeyError = (error: unknown) => typeof error === "object" && error !== null && (error as { code?: unknown }).code === 11000;

// Where a sign-up came from (the ad's utm_* tags and Meta's fbclid, kept
// by the landing page): only those and when they landed, nothing else.
/**
 * An optional mobile number: "" when left empty, the number as +91 and 10
 * digits for an Indian number (or + and 8 to 15 digits for another country),
 * null when it isn't a phone number.
 */
export function phoneField(value: unknown): string | null {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (!/^[+\d\s()-]+$/.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+")) {
    if (digits.startsWith("91")) return digits.length === 12 && /^[6-9]/.test(digits.slice(2)) ? `+${digits}` : null;
    return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  }
  const local = digits.length === 11 && digits.startsWith("0") ? digits.slice(1) : digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
  return local.length === 10 && /^[6-9]/.test(local) ? `+91${local}` : null;
}

function sourceField(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([key, item]) => (key.startsWith("utm_") || key === "landedAt" || key === "fbclid") && key.length <= 40 && typeof item === "string")
    .slice(0, 9)
    // Meta's click id is long; everything else is short.
    .map(([key, item]) => [key, (item as string).slice(0, key === "fbclid" ? 500 : 100)]);
  return entries.length ? Object.fromEntries(entries) : undefined;
}

// Where the visit came from and what the visitor allowed, sent with sign up
// and sign in (lib/auth-client.ts): the app's analytics context, the
// cookie banner's answer, and Meta's browser cookie (fbp) for matching.
function arrivalOf(body: Record<string, unknown>) {
  return {
    context: cleanContext({ ...(typeof body.context === "object" && body.context ? body.context : {}) }),
    marketingConsent: body.marketingConsent === true,
    fbp: typeof body.fbp === "string" && /^fb\.\d\.\d+\.\d+$/.test(body.fbp) ? body.fbp : undefined,
    funnel: funnelSessionOf(body.funnel),
  };
}

const publicUrl = () => (process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? "https://theinnerpause.com").replace(/\/$/, "");

// A new account: counted (events-store.ts) and, if allowed, told to Meta as
// CompleteRegistration with the id the browser's Pixel uses too (signup-<id>).
async function countSignUp(c: Parameters<typeof clientIp>[0], id: string, record: UserDocument, method: string, arrival: ReturnType<typeof arrivalOf>) {
  await recordServerEvent("sign_up", { ...arrival.context, userId: new ObjectId(id) }, { method, with_phone: Boolean(record.phone) });
  // The ad funnel: the step and the browser's funnel id only, no account.
  await recordFunnelStep("registration", arrival.funnel);
  await sendMetaEvent({
    event: "CompleteRegistration",
    eventId: `signup-${id}`,
    user: { id, email: record.email, marketingConsent: record.marketingConsent, signupSource: record.signupSource },
    request: { ip: clientIp(c), userAgent: c.req.header("user-agent"), fbp: arrival.fbp },
    sourceUrl: `${publicUrl()}/welcome`,
  });
}

authRoutes.post("/signup", async (c) => {
  const body = await readJsonObject(c);
  if (!body) return invalidBody(c);
  const email = stringField(body.email);
  const password = passwordField(body.password);
  const fullName = stringField(body.fullName, MAX_NAME_LENGTH);
  // Optional at sign up (founder, 9 Dec): a mobile number, and whether
  // they're happy to get tips on WhatsApp.
  const phone = phoneField(body.phone);
  if (phone === null) return c.json({ error: "That mobile number doesn't look right. Use 10 digits, or leave it empty." }, 400);
  const whatsappOptIn = body.whatsappOptIn === true;

  if (!email || !email.includes("@") || email.length > MAX_EMAIL_LENGTH) {
    return c.json({ error: "A valid email is required." }, 400);
  }
  if (password.length < 6) {
    return c.json({ error: "Password must be at least 6 characters." }, 400);
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return c.json({ error: `Password must be at most ${MAX_PASSWORD_LENGTH} characters.` }, 400);
  }

  const existing = await findUserByEmail(email);
  if (existing) {
    return c.json({ error: "An account with this email already exists." }, 409);
  }
  const arrival = arrivalOf(body);

  let created: Awaited<ReturnType<typeof createUser>>;
  try {
    created = await createUser({
      email,
      passwordHash: await hashPassword(password),
      fullName,
      phone,
      whatsappOptIn,
      signupSource: sourceField(body.source),
      anonId: arrival.context.anonId,
      signupPlatform: arrival.context.platform,
      marketingConsent: arrival.marketingConsent,
    });
  } catch (error) {
    // Two sign-ups for the same email at once: the unique index catches it.
    if (isDuplicateKeyError(error)) return c.json({ error: "An account with this email already exists." }, 409);
    throw error;
  }
  const publicUser = toPublicUser(created.id, created.user);
  writeSession(c, publicUser);
  await countSignUp(c, created.id, created.user, "email", arrival);
  // The code to confirm the email, before the free Pause. A failed send
  // isn't an error here: the next screen offers to send it again.
  if (verificationRequired()) await sendVerificationCode({ ...created.user, _id: new ObjectId(created.id) });
  return c.json({ user: withAccount(publicUser, created.user) });
});

authRoutes.post("/login", async (c) => {
  const body = await readJsonObject(c);
  if (!body) return invalidBody(c);
  const email = stringField(body.email, MAX_EMAIL_LENGTH);
  const password = passwordField(body.password);
  if (!email || !password) {
    return c.json({ error: "Email and password are required." }, 400);
  }

  // Too many wrong passwords for this account: pause before trying again.
  const failureKey = `login-failure:${normalizeEmail(email)}`;
  if (countRecent(failureKey, LOGIN_WINDOW_MS) >= LOGIN_FAILURE_LIMIT) {
    return c.json({ error: "Too many sign-in attempts. Please wait 15 minutes, or reset your password." }, 429);
  }

  const record = await findUserByEmail(email);
  if (!record || password.length > MAX_PASSWORD_LENGTH || !(await verifyPassword(password, record.passwordHash))) {
    recordEvent(failureKey, LOGIN_WINDOW_MS);
    return c.json({ error: "Email or password is incorrect." }, 401);
  }
  clearEvents(failureKey);

  const publicUser = toPublicUser(record._id.toString(), record);
  writeSession(c, publicUser);
  await recordServerEvent("login", { ...arrivalOf(body).context, userId: record._id }, { method: "email" });
  return c.json({ user: withAccount(publicUser, record) });
});

// Dev-only: signs in as the local test listener, creating it on first use
// with an unguessable password nobody knows (auth/local-test.ts). Answers
// 404 everywhere the flag isn't on, so it doesn't exist in production.
authRoutes.post("/test-sign-in", async (c) => {
  if (!localTestAuthEnabled(process.env, c.req.url)) return c.json({ error: "Not found." }, 404);

  const found = await findOrCreateTestListener();
  if (!found) return c.json({ error: "Couldn't open the test account." }, 500);
  // The test listener stands in for someone who has confirmed their email.
  if (!found.user.emailVerifiedAt) await markEmailVerified(new ObjectId(found.id));
  const account = { id: found.id, user: (await findUserById(found.id)) ?? found.user };

  const publicUser = toPublicUser(account.id, account.user);
  writeSession(c, publicUser);
  return c.json({ user: withAccount(publicUser, account.user) });
});

async function findOrCreateTestListener(): Promise<{ id: string; user: UserDocument } | null> {
  const existing = await findUserByEmail(LOCAL_TEST_EMAIL);
  if (existing) return { id: existing._id.toString(), user: existing };
  try {
    return await createUser({
      email: LOCAL_TEST_EMAIL,
      passwordHash: await hashPassword(randomBytes(32).toString("base64url")),
      fullName: LOCAL_TEST_NAME,
    });
  } catch (error) {
    // Two first taps at once: the other one created it.
    if (!isDuplicateKeyError(error)) throw error;
    const created = await findUserByEmail(LOCAL_TEST_EMAIL);
    return created ? { id: created._id.toString(), user: created } : null;
  }
}

// Which one-tap sign ins are on, with the public ids the app needs to show
// them (no secrets): set GOOGLE_CLIENT_ID / APPLE_SERVICE_ID on the server.
authRoutes.get("/providers", (c) =>
  c.json({
    google: providerConfigured("google") ? { clientId: process.env.GOOGLE_CLIENT_ID!.trim() } : null,
    apple: providerConfigured("apple") ? { serviceId: process.env.APPLE_SERVICE_ID!.trim() } : null,
  }),
);

// Continue with Google / Apple: the provider's signed ID token says who it
// is (auth/oidc.ts). An account with that email signs in (the provider has
// verified the email); otherwise one is made, with a password nobody knows
// (they can set one with Forgot password).
authRoutes.post("/oidc", async (c) => {
  const body = await readJsonObject(c);
  if (!body) return invalidBody(c);
  const provider = body.provider === "google" || body.provider === "apple" ? (body.provider as Provider) : null;
  if (!provider || !providerConfigured(provider)) return c.json({ error: "This sign in isn't available." }, 400);
  const identity = await verifyIdToken(provider, stringField(body.idToken, 5000));
  if (!identity) return c.json({ error: "We couldn't confirm that sign in. Please try again." }, 401);

  const arrival = arrivalOf(body);
  let record = await findUserByEmail(identity.email);
  let created = false;
  if (!record) {
    // Apple gives the name only the first time, in the app, not in the token.
    const fullName = identity.name || stringField(body.fullName, MAX_NAME_LENGTH);
    try {
      await createUser({
        email: identity.email,
        passwordHash: await hashPassword(randomBytes(32).toString("base64url")),
        fullName,
        signupSource: sourceField(body.source),
        anonId: arrival.context.anonId,
        signupPlatform: arrival.context.platform,
        marketingConsent: arrival.marketingConsent,
      });
      created = true;
    } catch (error) {
      // Signed up twice at once: the first one made it.
      if (!isDuplicateKeyError(error)) throw error;
    }
    record = await findUserByEmail(identity.email);
  }
  if (!record) return c.json({ error: "We couldn't confirm that sign in. Please try again." }, 401);
  // Google and Apple have confirmed this email already.
  if (!record.emailVerifiedAt) {
    await markEmailVerified(record._id);
    record = (await findUserByEmail(identity.email)) ?? record;
  }
  const publicUser = toPublicUser(record._id.toString(), record);
  writeSession(c, publicUser);
  if (created) await countSignUp(c, record._id.toString(), record, provider, arrival);
  else await recordServerEvent("login", { ...arrival.context, userId: record._id }, { method: provider });
  return c.json({ user: withAccount(publicUser, record), created });
});

// A one-time sign in link for this account, to carry the sign in into
// another browser on the same phone (out of Instagram, to install). See
// auth/handoff.ts. A few an hour is plenty.
authRoutes.post("/handoff", async (c) => {
  const verified = await getVerifiedSession(c);
  if (!verified) return c.json({ error: "Authentication required." }, 401);
  const key = `handoff:${verified.record._id.toString()}`;
  if (countRecent(key, 60 * 60 * 1000) >= 10) return c.json({ error: "Too many links. Please wait a while." }, 429);
  recordEvent(key, 60 * 60 * 1000);
  return c.json({ token: await createHandoff(verified.record._id) });
});

// Opening that link in the other browser signs it in, once.
authRoutes.post("/handoff/redeem", async (c) => {
  const body = await readJsonObject(c);
  if (!body) return invalidBody(c);
  const userId = await redeemHandoff(stringField(body.token, 100));
  const record = userId ? await findUserById(userId.toString()) : null;
  if (!record) return c.json({ error: "This link has expired. Please sign in." }, 401);
  const publicUser = toPublicUser(record._id.toString(), record);
  writeSession(c, publicUser);
  return c.json({ user: withAccount(publicUser, record) });
});

authRoutes.post("/logout", (c) => {
  clearSession(c);
  return c.json({ ok: true });
});

// The email code (email-verification.ts): send another, and check one.
authRoutes.post("/verify-email/send", async (c) => {
  const verified = await getVerifiedSession(c);
  if (!verified) return c.json({ error: "Authentication required." }, 401);
  // A few an hour at most, whatever the wait between them.
  const key = `verify-email:${verified.record._id.toString()}`;
  if (countRecent(key, VERIFY_WINDOW_MS) >= VERIFY_EMAIL_LIMIT) {
    return c.json({ error: "That's a lot of codes. Please wait a while and try again." }, 429);
  }
  const result = await sendVerificationCode(verified.record);
  if (result.sent) recordEvent(key, VERIFY_WINDOW_MS);
  if (result.sent || result.reason === "verified") return c.json({ ok: true, verified: result.sent ? false : true });
  if (result.reason === "wait") return c.json({ error: `Please wait ${result.retryInSeconds} seconds before asking for another code.`, retryInSeconds: result.retryInSeconds }, 429);
  return c.json({ error: `We couldn't send the email just now. Please try again, or write to ${SUPPORT_EMAIL}.` }, 502);
});

authRoutes.post("/verify-email", async (c) => {
  const verified = await getVerifiedSession(c);
  if (!verified) return c.json({ error: "Authentication required." }, 401);
  const body = (await readJsonObject(c)) ?? {};
  const result = await checkVerificationCode(verified.record, stringField(body.code, 20) ?? "");
  if (result === "verified") {
    const record = (await findUserById(verified.record._id.toString())) ?? verified.record;
    return c.json({ user: withAccount(toPublicUser(record._id.toString(), record), record) });
  }
  const message: Record<Exclude<typeof result, "verified">, string> = {
    wrong: "That code isn't right. Check the email and try again.",
    expired: "That code has expired. Send a new one.",
    attempts: "Too many tries. Send a new code.",
    none: "Send a code first.",
  };
  return c.json({ error: message[result], reason: result }, 400);
});

authRoutes.get("/me", async (c) => {
  const verified = await getVerifiedSession(c);
  if (!verified) return c.json({ user: null });
  return c.json({ user: withAccount(toPublicUser(verified.record._id.toString(), verified.record), verified.record) });
});

// Deletes the account itself (You → Data & Privacy → Delete account): the
// user record goes; Pass payment records are kept, as the law requires, but
// no longer linked to anyone.
authRoutes.post("/delete-account", async (c) => {
  const verified = await getVerifiedSession(c);
  if (!verified) return c.json({ error: "Authentication required." }, 401);
  const userId = verified.record._id.toString();
  await detachOrdersFromUser(userId);
  await (await refundsCollection()).updateMany({ userId }, { $set: { userId: null } });
  await detachBugReportsFromUser(userId);
  await removeSubscriptionsForUser(userId);
  await deleteAllEntries(userId);
  await deleteUser(userId);
  clearSession(c);
  return c.json({ ok: true });
});

authRoutes.post("/forgot-password", async (c) => {
  const body = await readJsonObject(c);
  if (!body) return invalidBody(c);
  const email = stringField(body.email, MAX_EMAIL_LENGTH);
  if (!email) {
    return c.json({ error: "Email is required." }, 400);
  }

  const production = process.env.NODE_ENV === "production";
  // Without email set up, a live app can't deliver the link: say so (the
  // same answer for every address, so it reveals nothing about accounts).
  if (production && !mailerConfigured()) {
    return c.json({ error: `Password reset by email isn't set up yet. Email ${SUPPORT_EMAIL} and we'll help you back in.` }, 503);
  }

  const resetKey = `reset-email:${normalizeEmail(email)}`;
  const record = await findUserByEmail(email);
  // Each address gets a few emails an hour at most; extra requests get the
  // same reply, so nobody can flood an inbox or learn who has an account.
  if (record && countRecent(resetKey, RESET_WINDOW_MS) < RESET_EMAIL_LIMIT) {
    recordEvent(resetKey, RESET_WINDOW_MS);
    const token = createResetToken();
    await setResetToken(email, token, new Date(Date.now() + 60 * 60 * 1000));
    const appUrl = (process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
    const link = `${appUrl}/auth/reset-password?token=${token}`;
    if (mailerConfigured()) {
      try {
        await sendPasswordResetEmail(record.email, link);
      } catch (error) {
        // Logged without the link: a reset link in a log is a way in.
        console.error("[mail] reset email failed:", error instanceof Error ? error.message : error);
      }
    } else {
      // Development without email: the link goes to the server log instead.
      console.log(`Password reset link for ${email}: ${link}`);
    }
  }

  return c.json({ ok: true });
});

authRoutes.post("/reset-password", async (c) => {
  const body = await readJsonObject(c);
  if (!body) return invalidBody(c);
  const token = stringField(body.token, 200);
  const password = passwordField(body.password);
  if (!token || password.length < 6 || password.length > MAX_PASSWORD_LENGTH) {
    return c.json({ error: "A valid reset token and a password of 6 to 128 characters are required." }, 400);
  }

  const record = await findUserByResetToken(token);
  if (!record) {
    return c.json({ error: "This reset link is invalid or expired." }, 400);
  }

  // Also signs out every existing session (auth/session.ts checks the
  // password-change time), in case the old password was compromised.
  await updateUserPassword(record._id.toString(), await hashPassword(password));
  return c.json({ ok: true });
});
