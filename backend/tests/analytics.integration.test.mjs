import test from "node:test";
import assert from "node:assert/strict";

// Admin → Analytics and Advertising against a real MongoDB with known data:
// every number checked by hand, admins left out, unknowns null (never 0),
// filters, CSV, and admin-only access with tokens never sent back.
//   TEST_MONGODB_URI=mongodb://127.0.0.1:27018/ip-test npm test
const MONGO = process.env.TEST_MONGODB_URI && withDatabaseSuffix(process.env.TEST_MONGODB_URI, "analytics");
function withDatabaseSuffix(uri, suffix) {
  const url = new URL(uri);
  url.pathname = `${url.pathname.replace(/^\//, "") || "test"}-${suffix}`;
  return url.toString();
}
const skip = MONGO ? false : "set TEST_MONGODB_URI to a throwaway database";
const DAY = 24 * 60 * 60 * 1000;

async function setup() {
  process.env.MONGODB_URI = MONGO;
  process.env.AUTH_SECRET = "test-secret-for-analytics-0123456789";
  process.env.ADMIN_EMAILS = "founder@example.com";
  const { getDb, usersCollection, closeMongo } = await import("../src/mongo.ts");
  const { createSessionToken } = await import("../src/auth/session.ts");
  const { createApp } = await import("../src/app.ts");
  const report = await import("../src/analytics-report.ts");
  const db = await getDb();
  for (const name of ["users", "pass_orders", "events", "push_subscriptions", "settings", "meta_event_log"]) await db.collection(name).deleteMany({});
  return { db, users: await usersCollection(), createSessionToken, app: createApp(), report, closeMongo };
}

test("the dashboard's numbers come from the data, and unknowns stay unknown", { skip }, async () => {
  const { db, users, createSessionToken, app, report, closeMongo } = await setup();
  try {
    const now = new Date("2026-12-14T12:00:00Z");
    const inRange = new Date(now.getTime() - 5 * DAY);
    const longAgo = new Date(now.getTime() - 400 * DAY);
    const passEnds = new Date(now.getTime() + 300 * DAY);

    const make = async (doc) => (await users.insertOne({ passwordHash: "x", fullName: "T", phone: "", updatedAt: now, ...doc })).insertedId;
    const founder = await make({ email: "founder@example.com", createdAt: inRange });
    // Asha: from an Instagram ad, iPhone, finished the free Pause, bought the Pass.
    const asha = await make({
      email: "asha@example.com", createdAt: inRange, signupPlatform: "ios",
      signupSource: { utm_source: "instagram", utm_medium: "paid_social", utm_campaign: "winter", utm_content: "ad1", fbclid: "abc" },
      freePause: { pauseId: "p1", startedAt: inRange, completedAt: inRange, attempts: 1 },
      passExpiresAt: passEnds, passActivatedAt: inRange,
    });
    // Ravi: found it himself, Android, started the free Pause, stopped.
    await make({ email: "ravi@example.com", createdAt: inRange, signupPlatform: "android", freePause: { pauseId: "p2", startedAt: inRange, attempts: 1 } });
    // Meera: a customer from last year who renewed in the range.
    const meera = await make({ email: "meera@example.com", createdAt: longAgo, signupPlatform: "desktop", passExpiresAt: passEnds, passActivatedAt: longAgo });

    await db.collection("pass_orders").insertMany([
      { _id: "o1", userId: meera.toString(), amount: 100000, currency: "INR", status: "paid", createdAt: new Date(now.getTime() - 380 * DAY), paidAt: new Date(now.getTime() - 380 * DAY) },
      { _id: "o2", userId: meera.toString(), amount: 100000, currency: "INR", status: "paid", createdAt: inRange, paidAt: inRange },
      { _id: "o3", userId: asha.toString(), amount: 100000, currency: "INR", status: "paid", createdAt: inRange, paidAt: inRange },
      { _id: "o4", userId: founder.toString(), amount: 100000, currency: "INR", status: "paid", createdAt: inRange, paidAt: inRange },
      { _id: "o5", userId: asha.toString(), amount: 100000, currency: "INR", status: "created", createdAt: inRange },
    ]);
    const event = (name, extra = {}) => ({ name, at: inRange, by: "app", platform: "ios", browser: "safari", standalone: false, paid: false, ...extra });
    await db.collection("events").insertMany([
      event("landing_view", { anonId: "anon-asha-123", paid: true, utm: { source: "instagram", campaign: "winter", content: "ad1" } }),
      event("landing_view", { anonId: "anon-visitor-1", platform: "android", browser: "chrome" }),
      event("app_open", { anonId: "anon-asha-123", userId: asha, standalone: true }),
      event("app_open", { anonId: "anon-asha-123", userId: asha, at: new Date(inRange.getTime() + 2 * DAY) }),
      event("pause_completed", { anonId: "anon-asha-123", userId: asha }),
      event("install_clicked", { anonId: "anon-asha-123", userId: asha }),
      event("notification_permission", { anonId: "anon-asha-123", userId: asha, props: { state: "granted" } }),
      event("notification_sent", { userId: asha, by: "server" }),
      event("notification_opened", { anonId: "anon-asha-123", userId: asha, props: { kind: "practice" } }),
      event("pass_viewed", { anonId: "anon-asha-123", userId: asha }),
      event("checkout_opened", { userId: asha, by: "server" }),
      event("app_open", { anonId: "anon-founder-1", userId: founder }),
    ]);
    await db.collection("push_subscriptions").insertOne({ userId: asha.toString(), endpoint: "https://push.example/1", keys: { p256dh: "a", auth: "b" }, pathId: "sleep", reminderTime: "20:00", timezone: "Asia/Kolkata", active: true, createdAt: now, updatedAt: now });

    const filters = report.parseReportFilters({ from: "2026-11-15", to: "2026-12-14" }, now);
    const spend = { rows: [{ date: "2026-12-09", campaign: "winter", adset: "s", ad: "ad1", spend: 500, impressions: 1000, clicks: 40, currency: "INR" }] };
    const r = await report.buildAnalyticsReport(filters, now, spend);
    const value = (list, id) => list.find((item) => item.id === id).value;

    // A. Overview: the founder is left out everywhere.
    assert.equal(value(r.overview, "total_users"), 3);
    assert.equal(value(r.overview, "new_registrations"), 2);
    assert.equal(value(r.overview, "active_users"), 1);
    assert.equal(value(r.overview, "free_pauses_completed"), 1);
    assert.equal(value(r.overview, "paid_subscribers"), 2);
    assert.equal(value(r.overview, "revenue"), 2000);
    assert.equal(value(r.overview, "mrr"), 166.67);
    assert.equal(value(r.overview, "free_to_paid"), 100);

    // B. Acquisition, with spend from Meta.
    assert.equal(value(r.acquisition.metrics, "landing_visitors"), 2);
    assert.equal(value(r.acquisition.metrics, "paid_visitors"), 1);
    assert.equal(value(r.acquisition.metrics, "registrations_attributed"), 1);
    assert.equal(value(r.acquisition.metrics, "ad_spend"), 500);
    assert.equal(value(r.acquisition.metrics, "cost_per_registration"), 500);
    assert.equal(value(r.acquisition.metrics, "cac"), 500);
    assert.equal(value(r.acquisition.metrics, "roas"), 2);
    const winter = r.acquisition.campaigns.find((row) => row.key === "winter");
    assert.deepEqual([winter.visitors, winter.registrations, winter.paidUsers, winter.revenue, winter.spend, winter.clicks], [1, 1, 1, 1000, 500, 40]);

    // C. Funnel: ad click → paid for the people who signed up in the range.
    assert.deepEqual(r.funnel.stages.map((stage) => stage.count), [40, 2, 2, 2, 1, 1, 1, 1]);
    assert.equal(r.funnel.stages[4].conversion, 50);
    assert.equal(r.funnel.stages[4].dropOff, 50);
    assert.equal(value(r.funnel.conversions, "registration_to_paid"), 50);

    // D. PWA: confirmed vs inferred installs.
    assert.equal(value(r.pwa.metrics, "install_confirmed"), 0);
    assert.equal(value(r.pwa.metrics, "install_inferred"), 1);
    assert.equal(value(r.pwa.metrics, "standalone_opens"), 1);

    // E. Engagement: Asha came back on another day; Meera's Pass renewed.
    assert.equal(value(r.engagement, "returning_users"), 1);
    assert.equal(value(r.engagement, "retention_d1"), 50);
    assert.equal(value(r.engagement, "retention_d30"), null, "nobody has reached day 30: unavailable, not 0");
    assert.equal(value(r.engagement, "renewal_rate"), 100);

    // F. Revenue: new vs renewal; refunds aren't recorded, so unavailable.
    assert.equal(value(r.revenue.metrics, "revenue_new"), 1000);
    assert.equal(value(r.revenue.metrics, "revenue_renewal"), 1000);
    assert.equal(value(r.revenue.metrics, "refunds"), null);
    assert.deepEqual(r.revenue.daily, [{ period: "2026-12-09", revenue: 2000, newRevenue: 1000, renewalRevenue: 1000, orders: 2 }]);

    // G. Notifications.
    assert.equal(value(r.notifications, "active_subscriptions"), 1);
    assert.equal(value(r.notifications, "sent"), 1);
    assert.equal(value(r.notifications, "clicks"), 1);
    assert.equal(value(r.notifications, "delivered"), null);

    // Without Meta's spend, everything built on it is unavailable, not 0.
    const noSpend = await report.buildAnalyticsReport(filters, now, null);
    for (const id of ["ad_spend", "cost_per_visitor", "cost_per_registration", "cac", "roas"]) assert.equal(value(noSpend.acquisition.metrics, id), null, id);
    assert.equal(noSpend.funnel.stages[0].count, null);
    // Spend in another currency isn't compared with rupees.
    const dollars = await report.buildAnalyticsReport(filters, now, { rows: [{ ...spend.rows[0], currency: "USD" }] });
    assert.equal(value(dollars.acquisition.metrics, "ad_spend"), null);

    // Filters.
    const iphone = await report.buildAnalyticsReport({ ...filters, device: "ios" }, now, null);
    assert.equal(value(iphone.overview, "total_users"), 1);
    const existing = await report.buildAnalyticsReport({ ...filters, cohort: "existing" }, now, null);
    assert.equal(value(existing.overview, "new_registrations"), 0);
    assert.equal(value(existing.overview, "revenue"), 1000, "only Meera's renewal");
    const winterOnly = await report.buildAnalyticsReport({ ...filters, campaign: "winter" }, now, null);
    assert.equal(value(winterOnly.overview, "total_users"), 1);
    assert.equal(value(winterOnly.acquisition.metrics, "landing_visitors"), 1);

    // CSV: unknowns say so.
    const csv = report.analyticsCsv(r);
    assert.match(csv, /^Inner Pause analytics,2026-11-15 to 2026-12-14/);
    assert.match(csv, /F\. Revenue,Refunds,Unavailable,inr/);
    assert.match(csv, /winter,1,1,1,1,1000,500,40,500,2/);

    // Bad ranges are refused.
    assert.ok("error" in report.parseReportFilters({ from: "2026-12-14", to: "2026-12-01" }, now));
    assert.ok("error" in report.parseReportFilters({ from: "2024-01-01", to: "2026-12-01" }, now));

    // Admin only: everyone else is told it doesn't exist.
    const cookie = (id, email) => `ip_session=${createSessionToken({ id: id.toString(), email, fullName: "T", phone: "" })}`;
    const asAdmin = cookie(founder, "founder@example.com");
    const asAsha = cookie(asha, "asha@example.com");
    assert.equal((await app.request("/api/admin/analytics", { headers: { Cookie: asAsha } })).status, 404);
    assert.equal((await app.request("/api/admin/advertising", { headers: { Cookie: asAsha } })).status, 404);
    assert.equal((await app.request("/api/admin/analytics?from=2026-11-15&to=2026-12-14", { headers: { Cookie: asAdmin } })).status, 200);
    const download = await app.request("/api/admin/analytics.csv?from=2026-11-15&to=2026-12-14", { headers: { Cookie: asAdmin } });
    assert.match(download.headers.get("content-disposition"), /inner-pause-analytics-2026-11-15-to-2026-12-14\.csv/);

    // Advertising: checked, saved, and the token never comes back.
    const put = (body) => app.request("/api/admin/advertising", { method: "PUT", headers: { "Content-Type": "application/json", Cookie: asAdmin }, body: JSON.stringify(body) });
    assert.equal((await put({ enabled: true })).status, 400, "no Pixel id yet");
    assert.equal((await put({ pixelId: "12ab" })).status, 400);
    assert.equal((await put({ permittedEvents: ["Lead"] })).status, 400, "only the allowed Meta events");
    const token = "EAAB" + "x".repeat(60);
    const saved = await put({ enabled: true, pixelId: "123456789012345", capiToken: token, permittedEvents: ["PageView", "Purchase"], adAccountId: "act_998877665544" });
    assert.equal(saved.status, 200);
    const text = await saved.text();
    assert.ok(!text.includes(token), "the token is never sent back");
    const state = JSON.parse(text);
    assert.equal(state.settings.capiTokenSet, true);
    assert.deepEqual(state.settings.permittedEvents, ["PageView", "Purchase"]);
    const stored = await db.collection("settings").findOne({ _id: "tracking" });
    assert.ok(!JSON.stringify(stored).includes(token), "stored encrypted");
    assert.equal(stored.updatedBy, "founder@example.com");
    const config = await (await app.request("/api/config/tracking")).json();
    assert.deepEqual(config.meta, { pixelId: "123456789012345", events: ["PageView", "Purchase"] });
    const cleared = await (await put({ clearCapiToken: true })).json();
    assert.equal(cleared.settings.capiTokenSet, false);
    // A test event needs the Test Event Code, so it can never count as real.
    const tested = await (await app.request("/api/admin/advertising/test", { method: "POST", headers: { Cookie: asAdmin } })).json();
    assert.equal(tested.sent, false);
  } finally {
    await closeMongo();
  }
});
