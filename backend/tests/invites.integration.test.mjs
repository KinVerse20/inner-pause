import test from "node:test";
import assert from "node:assert/strict";

// Invite links (invite-store.ts) against a real MongoDB. Skips unless
// TEST_MONGODB_URI points at a throwaway database.
const MONGO = process.env.TEST_MONGODB_URI && withDatabaseSuffix(process.env.TEST_MONGODB_URI, "invites");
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
  const store = await import("../src/invite-store.ts");
  const { passStateOf } = await import("../src/pass-store.ts");
  const db = await getDb();
  for (const name of ["users", "invites", "pass_grants"]) await db.collection(name).deleteMany({});
  const users = await usersCollection();
  const invites = await store.invitesCollection();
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
  const invite = async (fields = {}) => {
    const checked = store.checkInviteInput(fields);
    assert.equal(checked.ok, true, checked.error);
    const doc = { _id: new (await import("mongodb")).ObjectId(), ...checked.value, uses: [], createdAt: new Date(), createdBy: "admin@example.com", ...(fields.raw ?? {}) };
    await invites.insertOne(doc);
    return doc;
  };
  return { db, users, invites, store, make, invite, passStateOf, closeMongo };
}

test("a claim gives 7 days, marks the 7-day reminder sent and logs the grant", { skip }, async () => {
  const { db, users, invites, store, make, invite, passStateOf, closeMongo } = await setup();
  try {
    const link = await invite({ code: "friends1" });
    assert.equal(link.code, "FRIENDS1");
    const id = await make();
    const before = Date.now();
    const result = await store.claimInvite(id, " friends1 ");
    assert.equal(result.status, "claimed");
    assert.equal(result.days, 7);
    const span = result.until.getTime() - before;
    assert.ok(span > 7 * DAY - 60_000 && span < 7 * DAY + 60_000);
    const user = await users.findOne({ _id: id });
    assert.equal(passStateOf(user).status, "active");
    assert.equal(user.invite.code, "FRIENDS1");
    assert.equal(user.invite.until.getTime(), result.until.getTime());
    assert.equal(user.passReminderDays, 7);
    assert.equal(user.passReminderSentFor.getTime(), result.until.getTime());
    const saved = await invites.findOne({ _id: link._id });
    assert.equal(saved.uses.length, 1);
    assert.equal(saved.uses[0].until.getTime(), result.until.getTime());
    assert.equal(await db.collection("pass_grants").countDocuments({ userId: id, by: "invite" }), 1);
  } finally {
    await closeMongo();
  }
});

test("one invite per account, ever; a Pass holder doesn't use a place", { skip }, async () => {
  const { invites, store, make, invite, closeMongo } = await setup();
  try {
    const a = await invite({ code: "LINKAAAA" });
    const b = await invite({ code: "LINKBBBB" });
    const id = await make();
    assert.equal((await store.claimInvite(id, "LINKAAAA")).status, "claimed");
    assert.equal((await store.claimInvite(id, "LINKAAAA")).status, "already-used");
    assert.equal((await store.claimInvite(id, "LINKBBBB")).status, "already-used");

    const payer = await make({ passExpiresAt: new Date(Date.now() + 300 * DAY) });
    assert.equal((await store.claimInvite(payer, "LINKBBBB")).status, "has-pass");
    // Lapsed Pass: can use it.
    const lapsed = await make({ passExpiresAt: new Date(Date.now() - DAY) });
    assert.equal((await store.claimInvite(lapsed, "LINKBBBB")).status, "claimed");

    assert.equal((await invites.findOne({ _id: a._id })).uses.length, 1);
    assert.equal((await invites.findOne({ _id: b._id })).uses.length, 1);
    assert.equal((await store.claimInvite(await make(), "NOPE1234")).status, "unknown");
  } finally {
    await closeMongo();
  }
});

test("10 places: the 11th gets full, even when all claim at once", { skip }, async () => {
  const { users, invites, store, make, invite, closeMongo } = await setup();
  try {
    const link = await invite({ code: "TENPLACE", places: 10 });
    const ids = await Promise.all(Array.from({ length: 25 }, () => make()));
    const results = await Promise.all(ids.map((id) => store.claimInvite(id, "TENPLACE")));
    assert.equal(results.filter((r) => r.status === "claimed").length, 10);
    assert.equal(results.filter((r) => r.status === "full").length, 15);
    assert.equal((await invites.findOne({ _id: link._id })).uses.length, 10);
    // Those turned away can still use another link later.
    assert.equal(await users.countDocuments({ invite: { $exists: true } }), 10);
    await invite({ code: "SECONDLK" });
    const loser = ids[results.findIndex((r) => r.status === "full")];
    assert.equal((await store.claimInvite(loser, "SECONDLK")).status, "claimed");
  } finally {
    await closeMongo();
  }
});

test("ended early or past its last day: ended", { skip }, async () => {
  const { store, make, invite, closeMongo } = await setup();
  try {
    await invite({ code: "ENDEDNOW", raw: { endedAt: new Date() } });
    await invite({ code: "PASTDATE", raw: { endsAt: new Date(Date.now() - DAY) } });
    assert.equal((await store.claimInvite(await make(), "ENDEDNOW")).status, "ended");
    assert.equal((await store.claimInvite(await make(), "PASTDATE")).status, "ended");
  } finally {
    await closeMongo();
  }
});

test("input checks", { skip }, async () => {
  const { store, closeMongo } = await setup();
  try {
    assert.equal(store.checkInviteInput({}).ok, true);
    assert.equal(store.checkInviteInput({}).value.places, 10);
    assert.equal(store.checkInviteInput({ code: "ab" }).ok, false);
    assert.equal(store.checkInviteInput({ places: 0 }).ok, false);
    assert.equal(store.checkInviteInput({ days: 91 }).ok, false);
    assert.equal(store.checkInviteInput({ endsAt: "2000-01-01" }).ok, false);
    assert.match(store.newCode(), /^[A-HJ-NP-Z2-9]{8}$/);
  } finally {
    await closeMongo();
  }
});

test("invite days: no 7-day email, then one 'free access ends tomorrow' email", { skip }, async () => {
  const { store, make, invite, closeMongo } = await setup();
  const sent = [];
  process.env.SMTP_HOST = "smtp.test";
  process.env.MAIL_FROM = "Inner Pause <no-reply@test>";
  const mailer = await import("../src/mailer.ts");
  const reminders = await import("../src/pass-reminders.ts");
  try {
    mailer.__setTransportForTests({ sendMail: async (message) => sent.push(message) });
    await invite({ code: "REMINDME" });
    const id = await make();
    const now = new Date();
    assert.equal((await store.claimInvite(id, "REMINDME", now)).status, "claimed");
    await reminders.sendPassReminders(new Date(now.getTime() + 60_000));
    await reminders.sendPassReminders(new Date(now.getTime() + 3 * DAY));
    assert.equal(sent.filter((m) => m.to?.toString().startsWith("u")).length, 0, "nothing in the first days");
    await reminders.sendPassReminders(new Date(now.getTime() + 6.3 * DAY));
    const mine = sent.filter((m) => m.to?.toString().startsWith("u"));
    assert.equal(mine.length, 1);
    assert.match(mine[0].subject, /free Inner Pause access ends tomorrow/i);
    await reminders.sendPassReminders(new Date(now.getTime() + 6.4 * DAY));
    assert.equal(sent.filter((m) => m.to?.toString().startsWith("u")).length, 1, "once only");
  } finally {
    mailer.__setTransportForTests(null);
    delete process.env.SMTP_HOST;
    delete process.env.MAIL_FROM;
    await closeMongo();
  }
});
