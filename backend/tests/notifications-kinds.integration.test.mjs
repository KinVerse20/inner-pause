import test from "node:test";
import assert from "node:assert/strict";

// Feedback 15 Dec 2026: the main switch and five kinds of notification, a
// reminder before a planned Moment, and the email code before the free Pause.
// Needs a throwaway database: TEST_MONGODB_URI=mongodb://127.0.0.1:27018/ip-test
// Its own database: the other push test clears every subscription while running alongside.
const MONGO = process.env.TEST_MONGODB_URI?.replace(/\/([^/?]+)(\?|$)/, "/$1-kinds$2");
const skip = MONGO ? false : "set TEST_MONGODB_URI to a throwaway database";

test("main switch, kinds and planned Moments decide what is sent", { skip }, async () => {
  process.env.MONGODB_URI = MONGO;
  process.env.AUTH_SECRET = "test-secret-for-kinds-0123456789abcdef";
  const webpush = await import("web-push");
  const keys = webpush.generateVAPIDKeys();
  process.env.VAPID_PUBLIC_KEY = keys.publicKey;
  process.env.VAPID_PRIVATE_KEY = keys.privateKey;

  const { getDb, usersCollection } = await import("../src/mongo.ts");
  const { createSessionToken } = await import("../src/auth/session.ts");
  const { createApp } = await import("../src/app.ts");
  const { kindOn, kindsOf } = await import("../src/reminders.ts");
  const db = await getDb();
  const users = await usersCollection();
  await users.deleteMany({ email: "kinds@example.com" });
  const { insertedId } = await users.insertOne({ email: "kinds@example.com", passwordHash: "x", fullName: "T", phone: "", createdAt: new Date(), updatedAt: new Date() });
  const cookie = `ip_session=${createSessionToken({ id: insertedId.toString(), email: "kinds@example.com", fullName: "T", phone: "" })}`;
  const app = createApp();
  const call = (method, path, body, withCookie = true) =>
    app.request(path, { method, headers: { "Content-Type": "application/json", ...(withCookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
  const sub = { endpoint: "https://push.example.com/kinds-1", keys: { p256dh: "BPk", auth: "au" } };
  await db.collection("push_subscriptions").deleteMany({ endpoint: sub.endpoint });

  try {
    // Older devices (Practice only) don't get the new kinds unasked.
    assert.equal(kindOn({}, "gentle"), false);
    assert.equal(kindOn({}, "practice"), true);
    assert.equal(kindOn({}, "pass"), true);
    assert.equal(kindOn({ enabled: true }, "gentle"), false, "daily calm is asked for, never assumed");
    assert.equal(kindOn({ enabled: true, kinds: { gentle: true } }, "gentle"), true);
    assert.equal(kindOn({ enabled: true }, "evening"), false, "evening check in is off until chosen");
    assert.equal(kindOn({ enabled: false, kinds: { gentle: true } }, "gentle"), false, "main switch off wins");

    assert.equal((await call("POST", "/api/practice/notifications/device", { subscription: sub, timezone: "Asia/Kolkata" }, false)).status, 401);
    assert.equal((await call("POST", "/api/practice/notifications/device", { subscription: sub, timezone: "Nowhere/Here" })).status, 400);
    assert.equal((await call("POST", "/api/practice/notifications/device", { subscription: sub, timezone: "Asia/Kolkata" })).status, 200);
    let status = await (await call("POST", "/api/practice/push-status", { endpoint: sub.endpoint })).json();
    assert.equal(status.device.enabled, true);
    assert.deepEqual(status.device.kinds, { gentle: false, practice: true, moments: true, evening: false, pass: true, routine: true });
    assert.equal(status.device.calmDays, "daily");

    // Daily calm on, 3 a week, at a time inside quiet hours only.
    assert.equal((await call("PATCH", "/api/practice/push-subscriptions", { endpoint: sub.endpoint, kinds: { gentle: true }, calmDays: "3week", gentleTime: "08:15" })).status, 200);
    assert.equal((await call("PATCH", "/api/practice/push-subscriptions", { endpoint: sub.endpoint, gentleTime: "23:30" })).status, 400, "quiet hours");
    assert.equal((await call("PATCH", "/api/practice/push-subscriptions", { endpoint: sub.endpoint, gentleTime: "06:00" })).status, 400, "quiet hours");
    assert.equal((await call("PATCH", "/api/practice/push-subscriptions", { endpoint: sub.endpoint, calmDays: "hourly" })).status, 400);
    status = await (await call("POST", "/api/practice/push-status", { endpoint: sub.endpoint })).json();
    assert.equal(status.device.kinds.gentle, true);
    assert.equal(status.device.calmDays, "3week");
    assert.equal(status.device.gentleTime, "08:15");
    assert.equal(status.reminder, null, "no Practice path yet");

    // One kind off, evening on at a new time.
    assert.equal((await call("PATCH", "/api/practice/push-subscriptions", { endpoint: sub.endpoint, kinds: { gentle: false, evening: true }, eveningTime: "22:00" })).status, 200);
    assert.equal((await call("PATCH", "/api/practice/push-subscriptions", { endpoint: sub.endpoint, eveningTime: "25:00" })).status, 400);
    status = await (await call("POST", "/api/practice/push-status", { endpoint: sub.endpoint })).json();
    assert.equal(status.device.kinds.gentle, false);
    assert.equal(status.device.kinds.evening, true);
    assert.equal(status.device.eveningTime, "22:00");

    // Plan a Moment: in the past is refused, in an hour is kept and listed.
    assert.equal((await call("POST", "/api/practice/notifications/moments", { endpoint: sub.endpoint, at: new Date(Date.now() - 60000).toISOString() })).status, 400);
    const at = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const planned = await (await call("POST", "/api/practice/notifications/moments", { endpoint: sub.endpoint, at, label: "Interview" })).json();
    assert.equal(planned.moment.label, "Interview");
    status = await (await call("POST", "/api/practice/push-status", { endpoint: sub.endpoint })).json();
    assert.equal(status.device.plannedMoments.length, 1);
    assert.equal((await call("DELETE", "/api/practice/notifications/moments", { endpoint: sub.endpoint, id: planned.moment.id })).status, 200);
    status = await (await call("POST", "/api/practice/push-status", { endpoint: sub.endpoint })).json();
    assert.equal(status.device.plannedMoments.length, 0);

    // Main switch off: kept, but nothing goes.
    assert.equal((await call("PATCH", "/api/practice/push-subscriptions", { endpoint: sub.endpoint, enabled: false })).status, 200);
    status = await (await call("POST", "/api/practice/push-status", { endpoint: sub.endpoint })).json();
    assert.equal(status.device.enabled, false);
    assert.equal(Object.values(kindsOf({ enabled: false })).length, 6);
  } finally {
    await db.collection("push_subscriptions").deleteMany({ endpoint: sub.endpoint });
    await users.deleteMany({ email: "kinds@example.com" });
  }
});

test("email code: required locally, five tries, then the free Pause opens", { skip }, async () => {
  process.env.MONGODB_URI = MONGO;
  process.env.LOCAL_TEST_AUTH = "true";
  const { usersCollection, closeMongo } = await import("../src/mongo.ts");
  const ev = await import("../src/email-verification.ts");
  const { startTrial } = await import("../src/pass-store.ts");
  const users = await usersCollection();
  const EMAIL = `verify-${Date.now()}@example.com`;
  const DEVICE = `device-${Date.now()}`;
  await users.deleteMany({ email: EMAIL });
  const { insertedId } = await users.insertOne({ email: EMAIL, passwordHash: "x", fullName: "V", phone: "", createdAt: new Date(), updatedAt: new Date() });
  const fresh = async () => users.findOne({ _id: insertedId });
  const logged = [];
  const original = console.log;
  console.log = (...args) => logged.push(args.join(" "));
  try {
    assert.equal(ev.verificationRequired(), true);
    assert.equal(ev.isEmailVerified(await fresh()), false);
    const refused = await startTrial(insertedId, "pause-1", DEVICE, new Date(), "calm");
    assert.equal(refused.allowed, false);
    assert.equal(refused.reason, "verify-email");

    const now = new Date();
    assert.deepEqual(await ev.sendVerificationCode(await fresh(), now), { sent: true });
    const again = await ev.sendVerificationCode(await fresh(), new Date(now.getTime() + 5000));
    assert.equal(again.reason, "wait", "30 s between codes");
    const code = logged.join("\n").match(/email code for verify-\d+@example\.com: (\d{6})/)[1];
    const wrong = code === "000000" ? "111111" : "000000";

    assert.equal(await ev.checkVerificationCode(await fresh(), wrong, now), "wrong");
    const doc = await fresh();
    assert.equal(doc.emailCodeHash.includes(code), false, "only the hash is kept");
    assert.equal(await ev.checkVerificationCode(await fresh(), code, new Date(now.getTime() + 16 * 60 * 1000)), "expired");
    assert.equal(await ev.checkVerificationCode(await fresh(), ` ${code.slice(0, 3)} ${code.slice(3)} `, now), "verified", "spaces are ignored");
    assert.equal(ev.isEmailVerified(await fresh()), true);
    const allowed = await startTrial(insertedId, "pause-1", DEVICE, new Date(), "calm");
    assert.equal(allowed.allowed, true, JSON.stringify(allowed));

    // Five wrong tries and even the right code stops working.
    await users.updateOne({ _id: insertedId }, { $unset: { emailVerifiedAt: "", emailCodeSentAt: "" } });
    await ev.sendVerificationCode(await fresh(), now);
    const code2 = logged.join("\n").match(/email code for verify-\d+@example\.com: (\d{6})/g).at(-1).slice(-6);
    const bad = code2 === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i += 1) await ev.checkVerificationCode(await fresh(), bad, now);
    assert.equal(await ev.checkVerificationCode(await fresh(), code2, now), "attempts");
  } finally {
    console.log = original;
    delete process.env.LOCAL_TEST_AUTH;
    await users.deleteMany({ email: EMAIL });
    await closeMongo();
  }
});
