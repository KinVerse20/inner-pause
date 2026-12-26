import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import https from "node:https";
import os from "node:os";
import path from "node:path";

// The reminder sender against a real MongoDB and a stand-in push service:
// what arrives is decrypted (RFC 8291 aes128gcm), so this proves the whole
// send, not just the scheduling. Needs a throwaway database:
//   TEST_MONGODB_URI=mongodb://127.0.0.1:27018/ip-push-test npm test
// (web push is always HTTPS, so the stand-in gets a throwaway self-signed
// certificate from openssl, trusted for this test process only.)
const MONGO = process.env.TEST_MONGODB_URI;
const skip = MONGO ? false : "set TEST_MONGODB_URI to a throwaway database";

function selfSignedCertificate() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "push-test-"));
  const key = path.join(dir, "key.pem");
  const cert = path.join(dir, "cert.pem");
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", cert, "-days", "1", "-subj", "/CN=127.0.0.1"], { stdio: "ignore" });
  const pair = { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
  fs.rmSync(dir, { recursive: true, force: true });
  return pair;
}

function hkdf(salt, ikm, info, length) {
  return Buffer.from(crypto.hkdfSync("sha256", ikm, salt, info, length));
}

/** Decrypts a web push body for a subscription we hold the private key of. */
function decrypt(body, receiver, authSecret) {
  const salt = body.subarray(0, 16);
  const keyLength = body[20];
  const senderPublic = body.subarray(21, 21 + keyLength);
  const ciphertext = body.subarray(21 + keyLength);
  const shared = receiver.computeSecret(senderPublic);
  const receiverPublic = receiver.getPublicKey();
  const ikm = hkdf(authSecret, shared, Buffer.concat([Buffer.from("WebPush: info\0"), receiverPublic, senderPublic]), 32);
  const cek = hkdf(salt, ikm, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
  const nonce = hkdf(salt, ikm, Buffer.from("Content-Encoding: nonce\0"), 12);
  const decipher = crypto.createDecipheriv("aes-128-gcm", cek, nonce);
  decipher.setAuthTag(ciphertext.subarray(ciphertext.length - 16));
  const plain = Buffer.concat([decipher.update(ciphertext.subarray(0, ciphertext.length - 16)), decipher.final()]);
  return plain.subarray(0, plain.lastIndexOf(2)).toString("utf8");
}

test("due reminders are sent once, encrypted, and dead subscriptions retire", { skip }, async () => {
  process.env.MONGODB_URI = MONGO;
  const webpush = await import("web-push");
  const keys = webpush.generateVAPIDKeys();
  process.env.VAPID_PUBLIC_KEY = keys.publicKey;
  process.env.VAPID_PRIVATE_KEY = keys.privateKey;
  webpush.setVapidDetails("mailto:test@innerpause.local", keys.publicKey, keys.privateKey);

  const { getDb } = await import("../src/mongo.ts");
  const { saveSubscription, listActiveSubscriptions } = await import("../src/push-store.ts");
  const { sendDueReminders } = await import("../src/push-scheduler.ts");
  const db = await getDb();
  await db.collection("push_subscriptions").deleteMany({});

  // A stand-in push service: answers each endpoint with the status we set.
  const received = [];
  const statusFor = { "/ok": 201, "/gone": 410, "/flaky": 500 };
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
  const server = https.createServer(selfSignedCertificate(), (req, res) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      received.push({ path: req.url, headers: req.headers, body: Buffer.concat(chunks) });
      res.writeHead(statusFor[req.url] ?? 201).end();
    });
  });
  await new Promise((resolve) => server.listen(0, resolve));
  const origin = `https://127.0.0.1:${server.address().port}`;

  const receiver = crypto.createECDH("prime256v1");
  receiver.generateKeys();
  const authSecret = crypto.randomBytes(16);
  const subscriptionKeys = { p256dh: receiver.getPublicKey().toString("base64url"), auth: authSecret.toString("base64url") };
  // 20:00 in Kolkata is 14:30 UTC.
  for (const path of ["/ok", "/gone", "/flaky"]) {
    await saveSubscription({ userId: "u1", endpoint: origin + path, keys: subscriptionKeys, pathId: "confidence", reminderTime: "20:00", timezone: "Asia/Kolkata" });
  }

  try {
    const first = await sendDueReminders(new Date("2026-11-25T14:31:00Z"));
    assert.deepEqual(first, { sent: 1, failed: 2 });

    const ok = received.find((item) => item.path === "/ok");
    assert.equal(ok.headers["content-encoding"], "aes128gcm");
    assert.match(ok.headers.authorization, /^vapid t=.+, k=.+/);
    // Discreet by default: the lock screen names neither the path nor the task.
    assert.deepEqual(JSON.parse(decrypt(ok.body, receiver, authSecret)), {
      title: "Inner Pause",
      body: "A few quiet minutes are ready for you, whenever you are.",
      tag: "practice-confidence-2026-11-25",
      url: "/practice/confidence",
    });

    const active = await listActiveSubscriptions();
    assert.deepEqual(active.map((item) => item.endpoint.replace(origin, "")).sort(), ["/flaky", "/ok"], "410 retires the subscription");
    assert.equal(active.find((item) => item.endpoint.endsWith("/flaky")).lastSentLocalDate, undefined, "a passing failure gives the claim back");

    received.length = 0;
    statusFor["/flaky"] = 201;
    const second = await sendDueReminders(new Date("2026-11-25T14:40:00Z"));
    assert.deepEqual(second, { sent: 1, failed: 0 }, "the retry goes out, the sent one doesn't repeat");
    assert.deepEqual(received.map((item) => item.path), ["/flaky"]);

    const nextDay = await sendDueReminders(new Date("2026-11-26T14:35:00Z"));
    assert.deepEqual(nextDay, { sent: 2, failed: 0 }, "a new local day sends again");

    // Daily calm: one line at the chosen time, opens Home, remembered so it doesn't repeat.
    const { saveDevice } = await import("../src/push-store.ts");
    await saveDevice({ userId: "u2", endpoint: origin + "/calm", keys: subscriptionKeys, timezone: "Asia/Kolkata", enabled: true, kinds: { gentle: true, practice: false }, gentleTime: "20:00", calmDays: "3week" });
    received.length = 0;
    // 2026-11-28 is a Saturday: nothing on 3 a week.
    await sendDueReminders(new Date("2026-11-28T14:31:00Z"));
    assert.equal(received.filter((item) => item.path === "/calm").length, 0, "3 a week skips Saturday");
    // 2026-11-30 is a Monday.
    await sendDueReminders(new Date("2026-11-30T14:31:00Z"));
    const calm = received.filter((item) => item.path === "/calm");
    assert.equal(calm.length, 1);
    const message = JSON.parse(decrypt(calm[0].body, receiver, authSecret));
    assert.equal(message.tag, "calm-2026-11-30");
    assert.equal(message.url, "/");
    assert.equal(Object.keys(message).sort().join(","), "body,tag,title,url", "no buttons");
    const stored = (await listActiveSubscriptions()).find((item) => item.endpoint.endsWith("/calm"));
    assert.deepEqual(stored.calmSent.map((item) => item.on), ["2026-11-30"]);

    // Daily routines: each at its own time, once a day, opening its Pause.
    // A routine within the hour of daily calm keeps daily calm quiet.
    const { updateSubscription } = await import("../src/push-store.ts");
    await saveDevice({ userId: "u3", endpoint: origin + "/routine", keys: subscriptionKeys, timezone: "Asia/Kolkata", enabled: true, kinds: { gentle: true, practice: false }, gentleTime: "07:45" });
    await updateSubscription("u3", origin + "/routine", { routines: { morning: "07:30", evening: "21:30" } });
    received.length = 0;
    // 07:30 in Kolkata is 02:00 UTC; 07:45 is 02:15.
    await sendDueReminders(new Date("2026-12-01T02:01:00Z"));
    await sendDueReminders(new Date("2026-12-01T02:05:00Z"));
    await sendDueReminders(new Date("2026-12-01T02:16:00Z"));
    const morning = received.filter((item) => item.path === "/routine").map((item) => JSON.parse(decrypt(item.body, receiver, authSecret)));
    assert.equal(morning.length, 1, "once, and daily calm stays quiet next to it");
    assert.equal(morning[0].url, "/routine/morning");
    assert.equal(morning[0].tag, "routine-morning-2026-12-01");
    // 21:30 Kolkata = 16:00 UTC.
    received.length = 0;
    await sendDueReminders(new Date("2026-12-01T16:00:30Z"));
    assert.deepEqual(received.filter((item) => item.path === "/routine").map((item) => JSON.parse(decrypt(item.body, receiver, authSecret)).url), ["/routine/evening"]);
    // Switched off: nothing the next day.
    await updateSubscription("u3", origin + "/routine", { routines: { morning: null } });
    received.length = 0;
    await sendDueReminders(new Date("2026-12-02T02:01:00Z"));
    assert.equal(received.filter((item) => item.path === "/routine").length, 0);
    assert.equal((await listActiveSubscriptions()).find((item) => item.endpoint.endsWith("/routine")).routines.morning, undefined);
  } finally {
    server.close();
    await db.collection("push_subscriptions").deleteMany({});
    await (await import("../src/mongo.ts")).closeMongo();
    delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
  }
});

test("You → Notifications: status, travel, time change, details, renewal and a test notification", { skip }, async () => {
  process.env.MONGODB_URI = MONGO;
  process.env.AUTH_SECRET = "test-secret-for-push-0123456789abcdef";
  const webpush = await import("web-push");
  const keys = webpush.generateVAPIDKeys();
  process.env.VAPID_PUBLIC_KEY = keys.publicKey;
  process.env.VAPID_PRIVATE_KEY = keys.privateKey;

  const { getDb, usersCollection, closeMongo } = await import("../src/mongo.ts");
  const { createSessionToken } = await import("../src/auth/session.ts");
  const { createApp } = await import("../src/app.ts");
  const { sendDueReminders } = await import("../src/push-scheduler.ts");
  const db = await getDb();
  await db.collection("push_subscriptions").deleteMany({});
  const users = await usersCollection();
  await users.deleteMany({ email: { $in: ["push-asha@example.com", "push-ravi@example.com"] } });
  const make = async (email) => {
    const { insertedId } = await users.insertOne({ email, passwordHash: "x", fullName: "Test", phone: "", createdAt: new Date(), updatedAt: new Date() });
    return `ip_session=${createSessionToken({ id: insertedId.toString(), email, fullName: "Test", phone: "" })}`;
  };
  const asha = await make("push-asha@example.com");
  const ravi = await make("push-ravi@example.com");
  const app = createApp();
  const call = (method, path, cookie, body) =>
    app.request(path, { method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });

  const received = [];
  const statusFor = {};
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
  const server = https.createServer(selfSignedCertificate(), (req, res) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      received.push({ path: req.url, body: Buffer.concat(chunks) });
      res.writeHead(statusFor[req.url] ?? 201).end();
    });
  });
  await new Promise((resolve) => server.listen(0, resolve));
  const origin = `https://127.0.0.1:${server.address().port}`;
  const receiver = crypto.createECDH("prime256v1");
  receiver.generateKeys();
  const authSecret = crypto.randomBytes(16);
  const subKeys = { p256dh: receiver.getPublicKey().toString("base64url"), auth: authSecret.toString("base64url") };
  const phone = { endpoint: `${origin}/phone`, keys: subKeys };

  try {
    // Signed out: nothing about anyone's reminder.
    assert.deepEqual(await (await call("POST", "/api/practice/push-status", null, { endpoint: phone.endpoint })).json(), { configured: true, signedIn: false, reminder: null });

    // A test notification works before any Practice path.
    assert.equal((await call("POST", "/api/practice/push-test", null, { subscription: phone })).status, 401);
    assert.equal((await call("POST", "/api/practice/push-test", asha, { subscription: phone })).status, 200);
    const test1 = JSON.parse(decrypt(received.at(-1).body, receiver, authSecret));
    assert.equal(test1.body, "Notifications work on this device.");

    // Start a path in Kolkata; status shows it.
    assert.equal((await call("POST", "/api/practice/push-subscriptions", asha, { subscription: phone, pathId: "sleep", reminderTime: "20:00", timezone: "Asia/Kolkata" })).status, 200);
    let status = await (await call("POST", "/api/practice/push-status", asha, { endpoint: phone.endpoint, timezone: "Asia/Kolkata" })).json();
    assert.equal(status.reminder.pathName, "Rest");
    assert.equal(status.reminder.details, false);

    // Someone else's account sees nothing and can change nothing.
    status = await (await call("POST", "/api/practice/push-status", ravi, { endpoint: phone.endpoint })).json();
    assert.equal(status.reminder, null);
    assert.equal((await call("PATCH", "/api/practice/push-subscriptions", ravi, { endpoint: phone.endpoint, reminderTime: "06:00" })).status, 404);

    // Travel to London: opening the app moves the reminder to London time.
    status = await (await call("POST", "/api/practice/push-status", asha, { endpoint: phone.endpoint, timezone: "Europe/London" })).json();
    assert.equal(status.reminder.timezone, "Europe/London");

    // New time and details on.
    assert.equal((await call("PATCH", "/api/practice/push-subscriptions", asha, { endpoint: phone.endpoint, reminderTime: "7:00" })).status, 400);
    assert.equal((await call("PATCH", "/api/practice/push-subscriptions", asha, { endpoint: phone.endpoint, reminderTime: "07:15", details: true })).status, 200);
    received.length = 0;
    // 07:15 in London (winter, UTC+0) is 07:15 UTC; 20:00 Kolkata would have been 14:30 UTC.
    assert.deepEqual(await sendDueReminders(new Date("2026-12-15T14:31:00Z")), { sent: 0, failed: 0 }, "the old Kolkata time no longer fires");
    assert.deepEqual(await sendDueReminders(new Date("2026-12-16T07:16:00Z")), { sent: 1, failed: 0 });
    const reminder = JSON.parse(decrypt(received.at(-1).body, receiver, authSecret));
    assert.equal(reminder.body, "A few minutes for your Rest path. Small steps count.", "details on: names the path");

    // The browser renews the subscription: the reminder follows it.
    const renewed = { endpoint: `${origin}/phone-2`, keys: subKeys };
    assert.equal((await call("POST", "/api/practice/push-subscriptions/renew", ravi, { oldEndpoint: phone.endpoint, subscription: renewed })).status, 404);
    assert.equal((await call("POST", "/api/practice/push-subscriptions/renew", asha, { oldEndpoint: phone.endpoint, subscription: renewed })).status, 200);
    status = await (await call("POST", "/api/practice/push-status", asha, { endpoint: renewed.endpoint })).json();
    assert.equal(status.reminder.reminderTime, "07:15");
    assert.equal(status.reminder.details, true);
    assert.equal(await db.collection("push_subscriptions").countDocuments({ endpoint: phone.endpoint }), 0);

    // Permission withdrawn on the phone: the push service answers 410, the test says so and the reminder stops.
    statusFor["/phone-2"] = 410;
    const gone = await call("POST", "/api/practice/push-test", asha, { subscription: renewed });
    assert.equal(gone.status, 410);
    status = await (await call("POST", "/api/practice/push-status", asha, { endpoint: renewed.endpoint })).json();
    assert.equal(status.reminder.active, false);

    // Tests are limited: five in ten minutes.
    const limited = [];
    for (let i = 0; i < 5; i += 1) limited.push((await call("POST", "/api/practice/push-test", asha, { subscription: phone })).status);
    assert.equal(limited.at(-1), 429);
  } finally {
    server.close();
    await db.collection("push_subscriptions").deleteMany({});
    await users.deleteMany({ email: { $in: ["push-asha@example.com", "push-ravi@example.com"] } });
    await closeMongo();
    delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
  }
});
