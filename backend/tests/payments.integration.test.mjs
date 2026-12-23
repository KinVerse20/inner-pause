import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createServer } from "node:http";

// The whole payment path through the API, against a stand-in for Razorpay's
// orders API (RAZORPAY_API_BASE): order, checkout's signed answer, verify,
// then the webhook for the same payment, which must not add a second year.
// Also the trial, bug report and admin routes with a real session.
//   TEST_MONGODB_URI=mongodb://127.0.0.1:27018/ip-pay-test npm test
// Its own database next to the one given: test files run at the same time.
const MONGO = process.env.TEST_MONGODB_URI && withDatabaseSuffix(process.env.TEST_MONGODB_URI, "payments");
function withDatabaseSuffix(uri, suffix) {
  const url = new URL(uri);
  url.pathname = `${url.pathname.replace(/^\//, "") || "test"}-${suffix}`;
  return url.toString();
}
const skip = MONGO ? false : "set TEST_MONGODB_URI to a throwaway database";
const DAY = 24 * 60 * 60 * 1000;
const sign = (secret, data) => createHmac("sha256", secret).update(data).digest("hex");

async function standInRazorpay() {
  let count = 0;
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      if (request.method === "POST" && request.url === "/v1/orders") {
        const order = JSON.parse(body);
        count += 1;
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ id: `order_test${count}`, amount: order.amount, currency: order.currency }));
        return;
      }
      const refund = request.method === "POST" && request.url?.match(/^\/v1\/payments\/([^/]+)\/refund$/);
      if (refund) {
        const ok = refund[1] !== "pay_fail";
        response.writeHead(ok ? 200 : 400, { "Content-Type": "application/json" });
        response.end(JSON.stringify(ok ? { id: `rfnd_${refund[1]}`, amount: JSON.parse(body).amount } : { error: { description: "The payment can't be refunded." } }));
        return;
      }
      response.writeHead(404).end();
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

async function setup() {
  process.env.MONGODB_URI = MONGO;
  process.env.AUTH_SECRET = "test-secret-for-payments-0123456789";
  process.env.RAZORPAY_KEY_ID = "rzp_test_stand";
  process.env.RAZORPAY_KEY_SECRET = "stand-in-key-secret";
  process.env.RAZORPAY_WEBHOOK_SECRET = "stand-in-webhook-secret";
  process.env.ADMIN_EMAILS = "founder@example.com";
  const razorpay = await standInRazorpay();
  process.env.RAZORPAY_API_BASE = razorpay.base;
  const { getDb, usersCollection, closeMongo } = await import("../src/mongo.ts");
  const { createSessionToken } = await import("../src/auth/session.ts");
  const { createApp } = await import("../src/app.ts");
  const db = await getDb();
  for (const name of ["users", "pass_orders", "bug_reports", "pass_grants", "admin_changes", "free_pause_claims", "auth_handoffs", "settings", "refund_requests"]) await db.collection(name).deleteMany({});
  const users = await usersCollection();
  const make = async (email) => {
    const { insertedId } = await users.insertOne({ email, passwordHash: "x", fullName: email.split("@")[0], phone: "", createdAt: new Date(), updatedAt: new Date() });
    const cookie = `ip_session=${createSessionToken({ id: insertedId.toString(), email, fullName: email.split("@")[0], phone: "" })}`;
    return { id: insertedId, cookie };
  };
  const done = async () => {
    razorpay.server.close();
    await closeMongo();
  };
  return { app: createApp(), db, users, make, done };
}

const json = (cookie, body) => ({ method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify(body) });

test("buy the Pass: order, verify, then the webhook for the same payment", { skip }, async () => {
  const { app, users, make, done } = await setup();
  try {
    const asha = await make("asha@example.com");
    const offer = await (await app.request("/api/pass", { headers: { Cookie: asha.cookie } })).json();
    assert.equal(offer.available, true);
    assert.equal(offer.pass.status, "none");

    const orderResponse = await app.request("/api/pass/order", { method: "POST", headers: { Cookie: asha.cookie } });
    assert.equal(orderResponse.status, 200);
    const order = await orderResponse.json();
    assert.equal(order.amount, 100000, "₹1,000 in paise");
    assert.equal(order.keyId, "rzp_test_stand");

    // A forged signature is refused.
    const forged = await app.request("/api/pass/verify", json(asha.cookie, { orderId: order.orderId, paymentId: "pay_1", signature: "0".repeat(64) }));
    assert.equal(forged.status, 400);

    // Someone else can't claim Asha's order with a valid signature.
    const ravi = await make("ravi@example.com");
    const signature = sign("stand-in-key-secret", `${order.orderId}|pay_1`);
    const stolen = await app.request("/api/pass/verify", json(ravi.cookie, { orderId: order.orderId, paymentId: "pay_1", signature }));
    assert.equal(stolen.status, 404);

    const verified = await app.request("/api/pass/verify", json(asha.cookie, { orderId: order.orderId, paymentId: "pay_1", signature }));
    assert.equal(verified.status, 200);
    const { pass } = await verified.json();
    assert.equal(pass.status, "active");
    const end = Date.parse(pass.expiresAt);
    assert.ok(Math.abs(end - (Date.now() + 365 * DAY)) < 60_000);

    // Razorpay's webhook for the same payment: no second year.
    const event = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: "pay_1", order_id: order.orderId } } } });
    const badHook = await app.request("/api/pass/webhook", { method: "POST", headers: { "x-razorpay-signature": "nope" }, body: event });
    assert.equal(badHook.status, 400);
    const hook = await app.request("/api/pass/webhook", { method: "POST", headers: { "x-razorpay-signature": sign("stand-in-webhook-secret", event) }, body: event });
    assert.equal(hook.status, 200);
    assert.equal((await users.findOne({ _id: asha.id })).passExpiresAt.getTime(), end);

    // Paid by webhook alone (the app closed mid-payment): a second order renews.
    const second = await (await app.request("/api/pass/order", { method: "POST", headers: { Cookie: asha.cookie } })).json();
    const paid = JSON.stringify({ event: "order.paid", payload: { order: { entity: { id: second.orderId } }, payment: { entity: { id: "pay_2", order_id: second.orderId } } } });
    await app.request("/api/pass/webhook", { method: "POST", headers: { "x-razorpay-signature": sign("stand-in-webhook-secret", paid) }, body: paid });
    const renewed = (await users.findOne({ _id: asha.id })).passExpiresAt.getTime();
    assert.ok(Math.abs(renewed - (end + 365 * DAY)) < 1000, "a year on top");

    // An earlier lifetime Pass is never charged again.
    const old = await make("old@example.com");
    await users.updateOne({ _id: old.id }, { $set: { passLifetime: true } });
    assert.equal((await app.request("/api/pass/order", { method: "POST", headers: { Cookie: old.cookie } })).status, 409);
  } finally {
    await done();
  }
});

test("the trial through the API: older accounts get 3 days from the first Pause, 402 once over", { skip }, async () => {
  const { app, users, make, done } = await setup();
  try {
    const user = await make("trial@example.com");
    await users.updateOne({ _id: user.id }, { $set: { trialPlan: "days" } });
    const start = () => app.request("/api/pass/trial", json(user.cookie, { pauseId: "p1" }));
    const first = await start();
    assert.equal(first.status, 200);
    const { pass } = await first.json();
    assert.equal(pass.trial.kind, "days");
    assert.ok(pass.trial.startedAt && pass.trial.endsAt);
    assert.equal((await start()).status, 200, "again within the days");
    await users.updateOne({ _id: user.id }, { $set: { trialStartedAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000) } });
    const over = await start();
    assert.equal(over.status, 402);
    assert.equal((await over.json()).allowed, false);
  } finally {
    await done();
  }
});

test("the free Pauses through the API: any 2 Pauses, counted at 10 seconds, then 402", { skip }, async () => {
  const { app, make, done } = await setup();
  try {
    const user = await make("free@example.com");
    const start = (pauseId, kind = null, deviceId = "device-api-0001") => app.request("/api/pass/trial", json(user.cookie, { pauseId, kind, deviceId }));
    const count = (pauseId, kind = "anything") => app.request("/api/pass/trial/count", json(user.cookie, { pauseId, kind }));
    // Any Pause is one of the two (what an older app sends as kind is ignored).
    const first = await start("focus-1", "focus");
    assert.equal(first.status, 200);
    const { pass } = await first.json();
    assert.equal(pass.trial.free.sleep.pauseId, "focus-1");
    assert.equal((await count("focus-1")).status, 200);
    assert.equal((await start("focus-1")).status, 200, "the same Pause, to finish it");

    assert.equal((await start("practice-1", "sleep")).status, 200, "the second free one");
    const counted = await count("practice-1", "calm");
    assert.ok((await counted.json()).pass.trial.completedAt);
    const third = await start("reset-1");
    assert.equal(third.status, 402);
    assert.equal((await third.json()).reason, "used");

    // Signed out: 401. A second account on the same device: refused.
    assert.equal((await app.request("/api/pass/trial", json("", { pauseId: "x", kind: "calm" }))).status, 401);
    const second2 = await make("free2@example.com");
    const refused = await app.request("/api/pass/trial", json(second2.cookie, { pauseId: "pause-9", kind: "calm", deviceId: "device-api-0001" }));
    assert.equal(refused.status, 402);
    assert.equal((await refused.json()).reason, "device");
  } finally {
    await done();
  }
});

test("a one-time sign in link signs another browser in once, within 10 minutes", { skip }, async () => {
  const { app, make, done } = await setup();
  try {
    const user = await make("handoff@example.com");
    assert.equal((await app.request("/api/auth/handoff", json("", {}))).status, 401);
    const { token } = await (await app.request("/api/auth/handoff", json(user.cookie, {}))).json();
    assert.ok(token.length >= 20);
    const redeem = () => app.request("/api/auth/handoff/redeem", json("", { token }));
    const first = await redeem();
    assert.equal(first.status, 200);
    assert.match(first.headers.get("set-cookie") ?? "", /=/, "a session cookie");
    assert.equal((await first.json()).user.email, "handoff@example.com");
    assert.equal((await redeem()).status, 401, "only once");
    assert.equal((await app.request("/api/auth/handoff/redeem", json("", { token: "not-a-real-token-at-all" }))).status, 401);
  } finally {
    await done();
  }
});

test("sign up keeps an optional mobile number and the WhatsApp tick, and admin can download sign ups", { skip }, async () => {
  const { app, users, make, done } = await setup();
  try {
    const signup = (body) => app.request("/api/auth/signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: "secret-1", fullName: "Riya", ...body }) });
    assert.equal((await signup({ email: "nophone@example.com" })).status, 200);
    assert.equal((await signup({ email: "badphone@example.com", phone: "12345" })).status, 400);
    assert.equal((await signup({ email: "phone@example.com", phone: "098765 43210", whatsappOptIn: true })).status, 200);
    assert.equal((await signup({ email: "phone2@example.com", phone: "+91 91234 56789", whatsappOptIn: false })).status, 200);
    const withPhone = await users.findOne({ email: "phone@example.com" });
    assert.equal(withPhone.phone, "+919876543210");
    assert.equal(withPhone.whatsappOptIn, true);
    assert.ok(withPhone.whatsappOptInAt instanceof Date);
    const noTick = await users.findOne({ email: "phone2@example.com" });
    assert.equal(noTick.phone, "+919123456789");
    assert.equal(noTick.whatsappOptIn, undefined);
    assert.equal((await users.findOne({ email: "nophone@example.com" })).phone, "");

    const founder = await make(process.env.ADMIN_EMAILS.split(",")[0]);
    const csv = await app.request("/api/admin/users.csv", { headers: { Cookie: founder.cookie } });
    assert.equal(csv.status, 200);
    assert.match(csv.headers.get("content-type"), /text\/csv/);
    const text = await csv.text();
    assert.match(text, /"Name","Email","Phone","WhatsApp OK"/);
    assert.match(text, /"phone@example.com","\+919876543210","yes"/);
    const stranger = await make("stranger@example.com");
    assert.equal((await app.request("/api/admin/users.csv", { headers: { Cookie: stranger.cookie } })).status, 404);
  } finally {
    await done();
  }
});

test("a bug report with a screenshot, and Valid gives a month once", { skip }, async () => {
  const { app, db, users, make, done } = await setup();
  try {
    const user = await make("reporter@example.com");
    const founder = await make("founder@example.com");
    const png = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a5f0a1a30000000049454e44ae426082", "hex");

    // Not an image: refused.
    const fake = new FormData();
    fake.set("description", "The Pause stopped when I locked my phone");
    fake.set("screenshot", new File([Buffer.from("not an image at all")], "shot.png", { type: "image/png" }));
    assert.equal((await app.request("/api/bugs", { method: "POST", headers: { Cookie: user.cookie }, body: fake })).status, 415);

    const form = new FormData();
    form.set("description", "The Pause stopped when I locked my phone");
    form.set("page", "/pause/player · 390×844");
    form.set("screenshot", new File([png], "shot.png", { type: "image/png" }));
    const created = await app.request("/api/bugs", { method: "POST", headers: { Cookie: user.cookie }, body: form });
    assert.equal(created.status, 201);
    const { id } = await created.json();

    // A normal user can't see admin.
    assert.equal((await app.request("/api/admin/bugs", { headers: { Cookie: user.cookie } })).status, 404);

    const list = await (await app.request("/api/admin/bugs?status=new", { headers: { Cookie: founder.cookie } })).json();
    assert.equal(list.reports.length, 1);
    assert.equal(list.reports[0].hasScreenshot, true);
    const shot = await app.request(`/api/admin/bugs/${id}/screenshot`, { headers: { Cookie: founder.cookie } });
    assert.equal(shot.status, 200);
    assert.equal(shot.headers.get("content-type"), "image/png");

    // Two clicks on Valid at once: one month, not two.
    const valid = () => app.request(`/api/admin/bugs/${id}/status`, json(founder.cookie, { status: "valid" }));
    const results = await Promise.all([valid(), valid()]);
    const bodies = await Promise.all(results.map((response) => response.json()));
    assert.equal(bodies.filter((body) => body.rewarded).length, 1);
    const end = (await users.findOne({ _id: user.id })).passExpiresAt.getTime();
    assert.ok(Math.abs(end - (Date.now() + 30 * DAY)) < 60_000);
    // Back to New and Valid again: still no second month.
    await app.request(`/api/admin/bugs/${id}/status`, json(founder.cookie, { status: "new" }));
    const again = await (await valid()).json();
    assert.equal(again.rewarded, false);
    assert.equal((await users.findOne({ _id: user.id })).passExpiresAt.getTime(), end);
    assert.equal(await db.collection("pass_grants").countDocuments({ userId: user.id }), 1);

    // The reporter sees it accepted, with the month it gave.
    const mine = await (await app.request("/api/bugs/mine", { headers: { Cookie: user.cookie } })).json();
    assert.equal(mine.reports[0].status, "valid");
    assert.ok(mine.reports[0].rewardedUntil);
    assert.equal((await app.request("/api/bugs/mine")).status, 401);

    // A second report turned down: a reason is required, and the reporter sees it.
    const second = new FormData();
    second.set("description", "The button looks a bit pale to me");
    const { id: secondId } = await (await app.request("/api/bugs", { method: "POST", headers: { Cookie: user.cookie }, body: second })).json();
    const noReason = await app.request(`/api/admin/bugs/${secondId}/status`, json(founder.cookie, { status: "not-a-bug" }));
    assert.equal(noReason.status, 400);
    const withReason = await app.request(`/api/admin/bugs/${secondId}/status`, json(founder.cookie, { status: "not-a-bug", note: "That pale look is on purpose, for a calmer screen." }));
    assert.equal(withReason.status, 200);
    assert.equal((await withReason.json()).report.adminNote, "That pale look is on purpose, for a calmer screen.");
    const after = await (await app.request("/api/bugs/mine", { headers: { Cookie: user.cookie } })).json();
    const turnedDown = after.reports.find((report) => report.id === secondId);
    assert.equal(turnedDown.status, "not-a-bug");
    assert.equal(turnedDown.note, "That pale look is on purpose, for a calmer screen.");
    // Someone else never sees it.
    const other = await make("other@example.com");
    assert.equal((await (await app.request("/api/bugs/mine", { headers: { Cookie: other.cookie } })).json()).reports.length, 0);

    // By hand, from the Users tab.
    const found = await (await app.request("/api/admin/users?q=reporter", { headers: { Cookie: founder.cookie } })).json();
    assert.equal(found.users[0].email, "reporter@example.com");
    const extended = await app.request(`/api/admin/users/${user.id}/extend`, json(founder.cookie, { days: 30 }));
    assert.equal(extended.status, 200);
    assert.ok(Math.abs((await users.findOne({ _id: user.id })).passExpiresAt.getTime() - (end + 30 * DAY)) < 1000);

    // Leave no test screenshot behind.
    const { fileStore } = await import("../src/file-store.ts");
    for (const report of await db.collection("bug_reports").find({ screenshotKey: { $exists: true } }).toArray()) await fileStore().remove(report.screenshotKey);
  } finally {
    await done();
  }
});

test("admin opens an account and changes it, and each change is logged", { skip }, async () => {
  const { app, db, users, make, done } = await setup();
  try {
    const user = await make("meera@example.com");
    const founder = await make("founder@example.com");
    const patch = (cookie, body) => app.request(`/api/admin/users/${user.id}`, { ...json(cookie, body), method: "PATCH" });

    // Not an admin: the route doesn't exist.
    assert.equal((await app.request(`/api/admin/users/${user.id}`, { headers: { Cookie: user.cookie } })).status, 404);
    assert.equal((await patch(user.cookie, { fullName: "Me" })).status, 404);

    // An admin has everything without buying, and is never charged.
    const founderPass = (await (await app.request("/api/auth/me", { headers: { Cookie: founder.cookie } })).json()).user.pass;
    assert.equal(founderPass.status, "active");
    assert.equal(founderPass.lifetime, true);
    assert.equal((await app.request("/api/pass/order", { method: "POST", headers: { Cookie: founder.cookie } })).status, 409);

    const opened = await (await app.request(`/api/admin/users/${user.id}`, { headers: { Cookie: founder.cookie } })).json();
    assert.equal(opened.user.email, "meera@example.com");

    // The newest accounts show with no search.
    const list = await (await app.request("/api/admin/users", { headers: { Cookie: founder.cookie } })).json();
    assert.equal(list.users.length, 2);

    // Details, an email someone else has, then a free one.
    assert.equal((await patch(founder.cookie, { email: "founder@example.com" })).status, 409);
    const details = await (await patch(founder.cookie, { fullName: "Meera S", phone: "98765 43210", email: "Meera.S@Example.com" })).json();
    assert.deepEqual(details.changed.sort(), ["email", "fullName", "phone"]);
    assert.equal(details.user.email, "meera.s@example.com");

    // The Pass: an end date, then for life, then off again.
    const end = "2027-01-31T23:59:59+05:30";
    const dated = await (await patch(founder.cookie, { passExpiresAt: end })).json();
    assert.equal(dated.user.passExpiresAt, new Date(end).toISOString());
    assert.equal((await (await patch(founder.cookie, { passLifetime: true })).json()).user.pass.lifetime, true);
    const removed = await (await patch(founder.cookie, { passLifetime: false, passExpiresAt: null })).json();
    assert.equal(removed.user.pass.status, "none");

    // The trial starts again.
    await users.updateOne({ _id: user.id }, { $set: { trialStartedAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000) } });
    assert.equal((await (await patch(founder.cookie, { resetTrial: true })).json()).user.pass.trial.startedAt, null);

    // A new password: their old session stops working, the new password signs in.
    assert.equal((await patch(founder.cookie, { newPassword: "abc" })).status, 400);
    assert.equal((await patch(founder.cookie, { newPassword: "Fresh-pass-1" })).status, 200);
    assert.equal((await (await app.request("/api/auth/me", { headers: { Cookie: user.cookie } })).json()).user, null);
    const login = await app.request("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "meera.s@example.com", password: "Fresh-pass-1" }) });
    assert.equal(login.status, 200);

    // Every change logged with who made it, and never the password itself.
    const log = await db.collection("admin_changes").find({ userId: user.id }).toArray();
    assert.ok(log.length >= 6);
    assert.ok(log.every((entry) => entry.by === "founder@example.com"));
    assert.ok(!JSON.stringify(log).includes("Fresh-pass-1"));
  } finally {
    await done();
  }
});

test("admin pricing: only an admin changes it, it's checked, and orders use it", { skip }, async () => {
  const { app, make, done } = await setup();
  try {
    const admin = await make("founder@example.com");
    const asha = await make("asha-price@example.com");
    const put = (cookie, body) => app.request("/api/admin/pricing", { method: "PUT", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify(body) });

    const start = await (await app.request("/api/admin/pricing", { headers: { Cookie: admin.cookie } })).json();
    assert.deepEqual([start.priceInr, start.listPriceInr], [1000, 2000]);
    assert.notEqual((await put(asha.cookie, { priceInr: 1, listPriceInr: 2 })).status, 200);
    for (const bad of [{ priceInr: 1500, listPriceInr: 1200 }, { priceInr: 0, listPriceInr: 2000 }, { priceInr: 999.5, listPriceInr: 2000 }, { priceInr: "900", listPriceInr: 2000 }, {}]) {
      assert.equal((await put(admin.cookie, bad)).status, 400, JSON.stringify(bad));
    }
    const saved = await put(admin.cookie, { priceInr: 799, listPriceInr: 1599 });
    assert.equal(saved.status, 200);

    const offer = await (await app.request("/api/pass")).json();
    assert.deepEqual([offer.priceInr, offer.listPriceInr], [799, 1599]);
    const order = await (await app.request("/api/pass/order", { method: "POST", headers: { Cookie: asha.cookie } })).json();
    assert.equal(order.amount, 79900);

    // Back to the launch offer for the other tests.
    assert.equal((await put(admin.cookie, { priceInr: 1000, listPriceInr: 2000 })).status, 200);
  } finally {
    await done();
  }
});

test("refunds: ask within 14 days with a reason, the admin refunds through Razorpay (once) or declines", { skip }, async () => {
  const { app, db, users, make, done } = await setup();
  try {
    const founder = await make("founder@example.com");
    const asha = await make("refund-asha@example.com");
    const get = (cookie) => app.request("/api/pass/refund", { headers: { Cookie: cookie } });
    const ask = (cookie, body) => app.request("/api/pass/refund", json(cookie, body));

    // Nothing paid: no refund to ask for.
    assert.equal((await (await get(asha.cookie)).json()).payment, null);
    assert.equal((await ask(asha.cookie, { reason: "didnt-help" })).status, 404);

    const paidAt = new Date(Date.now() - 3 * DAY);
    await db.collection("pass_orders").insertOne({ _id: "order_r1", userId: asha.id.toString(), amount: 100000, currency: "INR", status: "paid", paymentId: "pay_r1", createdAt: paidAt, paidAt });
    await users.updateOne({ _id: asha.id }, { $set: { passExpiresAt: new Date(Date.now() + 360 * DAY) } });
    let info = await (await get(asha.cookie)).json();
    assert.equal(info.eligible, true);
    assert.equal(info.days, 14);
    assert.ok(info.reasons.length >= 4);
    assert.equal(JSON.stringify(info).includes("founder@"), false, "who it goes to is never shown");

    assert.equal((await ask(asha.cookie, { reason: "nope" })).status, 400);
    assert.equal((await ask(asha.cookie, { reason: "other" })).status, 400, "Something else needs a few words");
    const asked = await Promise.all([ask(asha.cookie, { reason: "didnt-help", details: "Not for me" }), ask(asha.cookie, { reason: "didnt-help", details: "Not for me" })]);
    assert.deepEqual(asked.map((r) => r.status).sort(), [201, 409], "one request per payment");
    info = await (await get(asha.cookie)).json();
    assert.equal(info.eligible, false);
    assert.equal(info.request.status, "pending");

    // Admin only.
    assert.equal((await app.request("/api/admin/refunds", { headers: { Cookie: asha.cookie } })).status, 404);
    const list = await (await app.request("/api/admin/refunds", { headers: { Cookie: founder.cookie } })).json();
    assert.equal(list.requests.length, 1);
    assert.equal(list.requests[0].details, "Not for me");
    const id = list.requests[0].id;
    assert.equal((await app.request(`/api/admin/refunds/${id}/decline`, json(founder.cookie, {}))).status, 400, "a reason for the user");

    // Refund: twice at once still pays once; the Pass ends.
    const refunds = await Promise.all([1, 2].map(() => app.request(`/api/admin/refunds/${id}/refund`, json(founder.cookie, {}))));
    assert.deepEqual(refunds.map((r) => r.status).sort(), [200, 409]);
    const saved = await db.collection("refund_requests").findOne({});
    assert.equal(saved.status, "refunded");
    assert.equal(saved.razorpayRefundId, "rfnd_pay_r1");
    assert.ok((await users.findOne({ _id: asha.id })).passExpiresAt.getTime() <= Date.now());
    assert.equal((await (await get(asha.cookie)).json()).request.status, "refunded");

    // Razorpay refuses: the request stays waiting, to try again.
    const ravi = await make("refund-ravi@example.com");
    await db.collection("pass_orders").insertOne({ _id: "order_r2", userId: ravi.id.toString(), amount: 100000, currency: "INR", status: "paid", paymentId: "pay_fail", createdAt: paidAt, paidAt });
    assert.equal((await ask(ravi.cookie, { reason: "too-expensive" })).status, 201);
    const raviId = (await db.collection("refund_requests").findOne({ paymentId: "pay_fail" }))._id.toString();
    assert.equal((await app.request(`/api/admin/refunds/${raviId}/refund`, json(founder.cookie, {}))).status, 502);
    assert.equal((await db.collection("refund_requests").findOne({ paymentId: "pay_fail" })).status, "pending");
    const declined = await app.request(`/api/admin/refunds/${raviId}/decline`, json(founder.cookie, { note: "Please write to us." }));
    assert.equal(declined.status, 200);
    assert.equal((await (await get(ravi.cookie)).json()).request.note, "Please write to us.");

    // After 14 days: not eligible.
    const old = await make("refund-old@example.com");
    const longAgo = new Date(Date.now() - 15 * DAY);
    await db.collection("pass_orders").insertOne({ _id: "order_r3", userId: old.id.toString(), amount: 100000, currency: "INR", status: "paid", paymentId: "pay_r3", createdAt: longAgo, paidAt: longAgo });
    assert.equal((await (await get(old.cookie)).json()).eligible, false);
    assert.equal((await ask(old.cookie, { reason: "didnt-help" })).status, 409);
  } finally {
    await done();
  }
});
