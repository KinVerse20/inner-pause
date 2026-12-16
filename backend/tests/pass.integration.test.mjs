import test from "node:test";
import assert from "node:assert/strict";

// The yearly Pass, the 3 day trial and the "ends soon" emails, against a
// real MongoDB. Skips unless TEST_MONGODB_URI points at a throwaway database:
//   TEST_MONGODB_URI=mongodb://127.0.0.1:27018/ip-pass-test npm test
// Its own database next to the one given: test files run at the same time.
const MONGO = process.env.TEST_MONGODB_URI && withDatabaseSuffix(process.env.TEST_MONGODB_URI, "pass");
function withDatabaseSuffix(uri, suffix) {
  const url = new URL(uri);
  url.pathname = `${url.pathname.replace(/^\//, "") || "test"}-${suffix}`;
  return url.toString();
}
const skip = MONGO ? false : "set TEST_MONGODB_URI to a throwaway database";
const DAY = 24 * 60 * 60 * 1000;

async function setup() {
  process.env.MONGODB_URI = MONGO;
  const { getDb, usersCollection, closeMongo } = await import("../src/mongo.ts");
  const store = await import("../src/pass-store.ts");
  const db = await getDb();
  await db.collection("users").deleteMany({});
  await db.collection("pass_orders").deleteMany({});
  await db.collection("free_pause_claims").deleteMany({});
  await db.collection("migrations").deleteMany({});
  const users = await usersCollection();
  const make = async (fields = {}) => {
    const { insertedId } = await users.insertOne({
      email: `u${Math.random().toString(36).slice(2)}@example.com`,
      passwordHash: "x",
      fullName: "Asha Rao",
      phone: "",
      createdAt: new Date(),
      updatedAt: new Date(),
      ...fields,
    });
    return insertedId;
  };
  return { db, users, store, make, closeMongo };
}

test("a paid order gives a year; paying again early adds a year to the end date", { skip }, async () => {
  const { db, users, store, make, closeMongo } = await setup();
  try {
    const id = await make();
    const order = async (orderId) =>
      db.collection("pass_orders").insertOne({ _id: orderId, userId: id.toString(), amount: 100000, currency: "INR", status: "created", createdAt: new Date() });

    await order("order_1");
    const first = await store.completePassOrder("order_1", "pay_1");
    assert.equal(first.status, "active");
    assert.equal(first.lifetime, false);
    const firstEnd = Date.parse(first.expiresAt);
    assert.ok(Math.abs(firstEnd - (Date.now() + 365 * DAY)) < 60_000, "ends a year from now");

    // The webhook reporting the same order again changes nothing.
    const again = await store.completePassOrder("order_1", "pay_1");
    assert.equal(again.expiresAt, first.expiresAt);

    await order("order_2");
    const renewed = await store.completePassOrder("order_2", "pay_2");
    assert.ok(Math.abs(Date.parse(renewed.expiresAt) - (firstEnd + 365 * DAY)) < 60_000, "a year on top of the old end date");

    // After a Pass has ended, a new one starts from today.
    await users.updateOne({ _id: id }, { $set: { passExpiresAt: new Date(Date.now() - 10 * DAY) } });
    await order("order_3");
    const fresh = await store.completePassOrder("order_3", "pay_3");
    assert.ok(Math.abs(Date.parse(fresh.expiresAt) - (Date.now() + 365 * DAY)) < 60_000);

    // An earlier lifetime Pass still reads as it was.
    const old = await make({ passLifetime: true });
    assert.deepEqual(store.passStateOf(await users.findOne({ _id: old })).lifetime, true);
  } finally {
    await closeMongo();
  }
});

test("older accounts: the trial is 3 days from the first Pause, started once, and an active Pass never uses it", { skip }, async () => {
  const { users, store, make, closeMongo } = await setup();
  try {
    const id = await make({ trialPlan: "days" });
    const before = store.passStateOf(await users.findOne({ _id: id }));
    assert.equal(before.trial.startedAt, null, "signing up doesn't start it");
    let result = await store.startTrial(id);
    assert.equal(result.allowed, true);
    const startedAt = Date.parse(result.pass.trial.startedAt);
    assert.ok(Math.abs(startedAt - Date.now()) < 60_000);
    assert.equal(Date.parse(result.pass.trial.endsAt), startedAt + 3 * DAY);
    // Later Pauses within the days: allowed, and the start doesn't move.
    result = await store.startTrial(id, "p2", "", new Date(Date.now() + 2 * DAY));
    assert.equal(result.allowed, true);
    assert.equal(Date.parse(result.pass.trial.startedAt), startedAt);
    // After 3 days: refused.
    result = await store.startTrial(id, "p3", "", new Date(Date.now() + 3 * DAY + 60_000));
    assert.equal(result.allowed, false, "a Pause after the 3 days is refused");

    // Two devices starting it at once: one start time.
    const racer = await make({ trialPlan: "days" });
    await Promise.all([store.startTrial(racer), store.startTrial(racer)]);
    assert.ok((await users.findOne({ _id: racer })).trialStartedAt instanceof Date);

    const paid = await make({ trialPlan: "days", passExpiresAt: new Date(Date.now() + 30 * DAY) });
    result = await store.startTrial(paid);
    assert.equal(result.allowed, true);
    assert.equal(result.pass.trial.startedAt, null, "the Pass doesn't touch the trial");
  } finally {
    await closeMongo();
  }
});

test("the trial ends soon email goes once, under a day before the end, only without a Pass", { skip }, async () => {
  const { users, make, closeMongo } = await setup();
  const sent = [];
  process.env.SMTP_HOST = "smtp.test";
  process.env.MAIL_FROM = "Inner Pause <no-reply@test>";
  const mailer = await import("../src/mailer.ts");
  const reminders = await import("../src/pass-reminders.ts");
  try {
    mailer.__setTransportForTests({ sendMail: async (message) => sent.push(message) });
    const now = new Date();
    const ending = await make({ email: "ending@example.com", trialStartedAt: new Date(now.getTime() - 2.5 * DAY) });
    await make({ email: "early@example.com", trialStartedAt: new Date(now.getTime() - 1 * DAY) });
    await make({ email: "over@example.com", trialStartedAt: new Date(now.getTime() - 4 * DAY) });
    await make({ email: "paid@example.com", trialStartedAt: new Date(now.getTime() - 2.5 * DAY), passExpiresAt: new Date(now.getTime() + 300 * DAY) });
    assert.equal((await reminders.sendTrialReminders(now)).sent, 1);
    assert.deepEqual(sent.map((message) => message.to), ["ending@example.com"]);
    assert.equal((await reminders.sendTrialReminders(now)).sent, 0, "once only");
    assert.ok((await users.findOne({ _id: ending })).trialReminderSentAt);
  } finally {
    delete process.env.SMTP_HOST;
    delete process.env.MAIL_FROM;
    mailer.__setTransportForTests(null);
    await closeMongo();
  }
});

test("extending a Pass adds days from its end date, or from today", { skip }, async () => {
  const { users, store, make, closeMongo } = await setup();
  try {
    const active = await make({ passExpiresAt: new Date(Date.now() + 10 * DAY) });
    const end = await store.extendPass(active, 30);
    assert.ok(Math.abs(end.getTime() - (Date.now() + 40 * DAY)) < 60_000);
    const none = await make();
    const fresh = await store.extendPass(none, 30);
    assert.ok(Math.abs(fresh.getTime() - (Date.now() + 30 * DAY)) < 60_000);
    assert.equal(store.passStateOf(await users.findOne({ _id: none })).status, "active");
  } finally {
    await closeMongo();
  }
});

test("the ends soon email goes 7 days and 1 day before, once each", { skip }, async () => {
  const { users, make, closeMongo } = await setup();
  const sent = [];
  process.env.SMTP_HOST = "smtp.test";
  process.env.MAIL_FROM = "Inner Pause <no-reply@test>";
  const mailer = await import("../src/mailer.ts");
  const reminders = await import("../src/pass-reminders.ts");
  try {
    mailer.__setTransportForTests({ sendMail: async (message) => sent.push(message) });
    const now = new Date();
    const endsIn = (days) => new Date(now.getTime() + days * DAY);
    const sixDays = await make({ passExpiresAt: endsIn(6.5) });
    await make({ passExpiresAt: endsIn(20) });
    await make({ passLifetime: true, passExpiresAt: endsIn(3) });

    await reminders.sendPassReminders(now);
    assert.equal(sent.length, 1, "only the Pass within 7 days");
    assert.match(sent[0].subject, /ends on/);
    await reminders.sendPassReminders(now);
    assert.equal(sent.length, 1, "not twice");

    // A day before: the second one.
    await reminders.sendPassReminders(new Date(now.getTime() + 5.7 * DAY));
    assert.equal(sent.length, 2);
    assert.match(sent[1].subject, /ends tomorrow/);

    // Renewed: the next end date gets its own emails later.
    const user = await users.findOne({ _id: sixDays });
    assert.equal(user.passReminderDays, 1);
  } finally {
    mailer.__setTransportForTests(null);
    delete process.env.SMTP_HOST;
    delete process.env.MAIL_FROM;
    await closeMongo();
  }
});

const HOUR = 60 * 60 * 1000;

test("new accounts: one free Sleep and one free Calm Pause, each used once it has played 10 seconds", { skip }, async () => {
  const { users, store, make, closeMongo } = await setup();
  try {
    const id = await make();
    const fresh = store.passStateOf(await users.findOne({ _id: id }));
    assert.equal(fresh.trial.kind, "pause");
    assert.deepEqual(fresh.trial.free, { sleep: null, calm: null });
    assert.equal(store.trialOpen(fresh.trial), true);

    const t0 = new Date();
    const start = (pauseId, kind, at = t0) => store.startTrial(id, pauseId, "device-aaaaaaaa", at, kind);

    // Anything but Sleep and Calm needs the Pass.
    let result = await start("focus-1", null);
    assert.equal(result.allowed, false);
    assert.equal(result.reason, "not-free");
    result = await start("focus-1", "focus");
    assert.equal(result.reason, "not-free");

    // Sleep: any Sleep Pause until one has played 10 seconds.
    result = await start("sleep-a", "sleep");
    assert.equal(result.allowed, true);
    assert.equal(result.pass.trial.free.sleep.pauseId, "sleep-a");
    result = await start("sleep-b", "sleep", new Date(t0.getTime() + 60_000));
    assert.equal(result.allowed, true, "swapped before it counted");
    let pass = await store.countFreePause(id, "sleep", "sleep-a");
    assert.equal(pass.trial.free.sleep.countedAt, null, "only the current free Sleep Pause counts");
    pass = await store.countFreePause(id, "sleep", "sleep-b");
    assert.ok(pass.trial.free.sleep.countedAt);
    assert.equal(store.trialOpen(pass.trial), true, "Calm is still free");

    // The counted one may be finished (same Pause, within 24 hours); no other Sleep Pause.
    assert.equal((await start("sleep-b", "sleep", new Date(t0.getTime() + 2 * HOUR))).allowed, true);
    result = await start("sleep-c", "sleep");
    assert.equal(result.allowed, false);
    assert.equal(result.reason, "used");
    assert.equal((await start("sleep-b", "sleep", new Date(t0.getTime() + 25 * HOUR))).allowed, false);

    // Calm, then both are used.
    assert.equal((await start("calm-a", "calm")).allowed, true);
    pass = await store.countFreePause(id, "calm", "calm-a");
    assert.ok(pass.trial.completedAt);
    assert.equal(store.trialOpen(pass.trial), false);
    result = await start("calm-b", "calm");
    assert.equal(result.reason, "used");
    result = await start("focus-2", null);
    assert.equal(result.reason, "used", "with the trial over, the Pass is the answer for everything");

    // Before 16 Dec: one free Pause listened to the end means both are used.
    const legacy = await make({ freePause: { pauseId: "old", startedAt: t0, attempts: 1, completedAt: t0 } });
    const legacyPass = store.passStateOf(await users.findOne({ _id: legacy }));
    assert.equal(store.trialOpen(legacyPass.trial), false);
    assert.equal((await store.startTrial(legacy, "s", "", t0, "sleep")).reason, "used");

    // An active Pass never touches it.
    const paid = await make({ passExpiresAt: new Date(Date.now() + 30 * 24 * HOUR) });
    result = await store.startTrial(paid, "p", "dev-paid-123", new Date(), "focus");
    assert.equal(result.allowed, true);
    assert.equal((await users.findOne({ _id: paid })).freeKinds, undefined);
  } finally {
    await closeMongo();
  }
});

test("a free Pause can't be counted twice or claimed twice by parallel requests", { skip }, async () => {
  const { users, store, make, closeMongo } = await setup();
  try {
    const id = await make();
    await Promise.all(["a", "b", "c", "d"].map((p) => store.startTrial(id, p, "device-race-01", new Date(), p < "c" ? "sleep" : "calm")));
    const kinds = (await users.findOne({ _id: id })).freeKinds;
    assert.ok(kinds.sleep && kinds.calm);
    assert.equal(await (await import("../src/mongo.ts")).getDb().then((db) => db.collection("free_pause_claims").countDocuments({ userId: id })), 1, "one claim");
    const pauseId = kinds.sleep.pauseId;
    await Promise.all([store.countFreePause(id, "sleep", pauseId), store.countFreePause(id, "sleep", pauseId)]);
    const after = await store.startTrial(id, pauseId === "a" ? "b" : "a", "device-race-01", new Date(), "sleep");
    assert.equal(after.reason, "used");
  } finally {
    await closeMongo();
  }
});

test("a second account on the same device or the same Gmail (dots, +tag) gets no free Pause; an admin can give it back", { skip }, async () => {
  const { users, store, make, closeMongo } = await setup();
  try {
    const first = await make({ email: "asha.rao@gmail.com" });
    assert.equal((await store.startTrial(first, "p1", "device-shared-1", new Date(), "calm")).allowed, true);

    const sameMailbox = await make({ email: "AshaRao+again@googlemail.com" });
    let result = await store.startTrial(sameMailbox, "p2", "device-other-22", new Date(), "calm");
    assert.equal(result.allowed, false);
    assert.equal(result.reason, "email");
    assert.equal(result.pass.trial.blocked, true);

    const sameDevice = await make({ email: "someone.else@example.com" });
    result = await store.startTrial(sameDevice, "p3", "device-shared-1", new Date(), "calm");
    assert.equal(result.allowed, false);
    assert.equal(result.reason, "device");

    const unrelated = await make({ email: "third@example.com" });
    assert.equal((await store.startTrial(unrelated, "p4", "device-third-33", new Date(), "calm")).allowed, true);

    // An admin gives it back (routes/admin.ts resetTrial): no longer refused.
    await users.updateOne({ _id: sameDevice }, { $unset: { freePause: "", freeKinds: "" }, $set: { freePauseGranted: true } });
    assert.equal((await store.startTrial(sameDevice, "p5", "device-shared-1", new Date(), "calm")).allowed, true);

    const { emailKeyOf } = await import("../src/free-pause-guard.ts");
    assert.equal(emailKeyOf("A.Sha.Rao+ads@Gmail.com"), "asharao@gmail.com");
    assert.equal(emailKeyOf("a.b+x@example.com"), "a.b@example.com", "dots kept outside Gmail");
  } finally {
    await closeMongo();
  }
});

test("existing accounts keep their 3 free days (migration runs once); new ones get the free Pause", { skip }, async () => {
  const { users, store, make, closeMongo } = await setup();
  try {
    const older = await make();
    const started = await make({ trialStartedAt: new Date() });
    const { runMigrations } = await import("../src/migrations.ts");
    await runMigrations();
    assert.equal((await users.findOne({ _id: older })).trialPlan, "days");
    assert.equal(store.passStateOf(await users.findOne({ _id: started })).trial.kind, "days");
    const newer = await make();
    await runMigrations();
    assert.equal((await users.findOne({ _id: newer })).trialPlan, undefined, "runs once: later accounts aren't touched");
    assert.equal(store.passStateOf(await users.findOne({ _id: newer })).trial.kind, "pause");
  } finally {
    await closeMongo();
  }
});
