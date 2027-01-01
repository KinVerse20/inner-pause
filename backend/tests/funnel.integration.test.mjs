import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createServer } from "node:http";

// The ad funnel through the API (funnel-store.ts), with a stand-in for
// Razorpay's orders API for checkout and purchase.
//   TEST_MONGODB_URI=mongodb://127.0.0.1:27018/ip-test npm test
const MONGO = process.env.TEST_MONGODB_URI && withDatabaseSuffix(process.env.TEST_MONGODB_URI, "funnel");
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
  for (const name of ["users", "pass_orders", "bug_reports", "pass_grants", "admin_changes", "free_pause_claims", "auth_handoffs", "settings", "refund_requests", "funnel", "events"]) await db.collection(name).deleteMany({});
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

const json = (cookie, body) => ({ method: "POST", headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });

// The ad funnel (funnel-store.ts): each step once per session, only the step,
// time, version and funnel id stored, sign up / checkout / purchase taken
// only from the server, and the readout's split and conversion.
test("the ad funnel counts each step once, stores nothing about the person, and reads out", { skip }, async () => {
  const { app, db, make, done } = await setup();
  try {
    const a1 = { sid: "a1session0000000001", variant: "v_a1" };
    const b1 = { sid: "b1session0000000001", variant: "v_b1" };
    const gen = { sid: "gensession000000001", variant: "anything-else" };
    const step = (step, funnel) => app.request("/api/funnel", json(null, { step, funnel }));

    for (const s of ["landing_view", "calm_start", "progress_25", "progress_50", "progress_75", "completion", "signup_view"]) {
      assert.equal((await step(s, a1)).status, 200);
      assert.equal((await (await step(s, a1)).json()).added, false, `${s} counted once`);
    }
    await step("landing_view", b1);
    await step("calm_start", b1);
    await step("landing_view", gen);

    // Steps only the server sees, junk and bad ids are refused.
    for (const s of ["registration", "checkout_open", "purchase", "feeling", ""]) assert.equal((await step(s, a1)).status, 400, s);
    assert.equal((await step("landing_view", { sid: "short" })).status, 400);
    assert.equal((await app.request("/api/funnel", json(null, { step: "landing_view" }))).status, 400);

    // Sign up: registration counted against the funnel id, no account in the record.
    const signup = await app.request("/api/auth/signup", json(null, { email: "riya@example.com", password: "secret-1", fullName: "Riya", funnel: a1 }));
    assert.equal(signup.status, 200);
    await step("price_view", a1);
    await step("payment_failed", a1);

    // Checkout and purchase, with the funnel id; a forged payment isn't counted.
    const asha = await make("asha@example.com");
    const order = await (await app.request("/api/pass/order", json(asha.cookie, { funnel: a1 }))).json();
    const forged = await app.request("/api/pass/verify", json(asha.cookie, { orderId: order.orderId, paymentId: "pay_1", signature: "0".repeat(64), funnel: a1 }));
    assert.equal(forged.status, 400);
    assert.equal(await db.collection("funnel").countDocuments({ step: "purchase" }), 0);
    const signature = sign("stand-in-key-secret", `${order.orderId}|pay_1`);
    assert.equal((await app.request("/api/pass/verify", json(asha.cookie, { orderId: order.orderId, paymentId: "pay_1", signature, funnel: a1 }))).status, 200);
    assert.equal((await app.request("/api/pass/verify", json(asha.cookie, { orderId: order.orderId, paymentId: "pay_1", signature, funnel: a1 }))).status, 200);

    const docs = await db.collection("funnel").find().toArray();
    for (const doc of docs) assert.deepEqual(Object.keys(doc).sort(), ["_id", "at", "sid", "step", "variant"]);
    assert.ok(!JSON.stringify(docs).includes("riya") && !JSON.stringify(docs).includes("asha"));
    assert.equal(docs.filter((doc) => doc.sid === a1.sid).length, 12, "all twelve steps, once each");
    assert.equal(docs.find((doc) => doc.sid === gen.sid).variant, "v_generic");

    // The readout (admin only).
    const founder = await make("founder@example.com");
    assert.equal((await app.request("/api/admin/funnel", { headers: { Cookie: asha.cookie } })).status, 404);
    const { report } = await (await app.request("/api/admin/funnel?since=2026-12-28", { headers: { Cookie: founder.cookie } })).json();
    const row = (name) => report.rows.find((r) => r.step === name);
    assert.deepEqual(row("landing_view").byVariant, { v_a1: 1, v_b1: 1, v_generic: 1 });
    assert.equal(row("landing_view").total, 3);
    assert.equal(row("calm_start").total, 2);
    assert.equal(row("calm_start").fromPrevious, 66.7);
    assert.equal(row("purchase").total, 1);
    const text = await (await app.request("/api/admin/funnel?format=text", { headers: { Cookie: founder.cookie } })).text();
    assert.match(text, /landing_view\s+3\s+1\s+1\s+1/);
    assert.match(text, /Estimate from the older events/);
  } finally {
    await done();
  }
});
