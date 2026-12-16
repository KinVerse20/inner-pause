import { META_EVENT_MAP, META_EVENTS, type MetaEventName } from "@inner-pause/shared";
import { Hono } from "hono";

import { analyticsCsv, buildAnalyticsReport, indiaDate, parseReportFilters } from "../analytics-report";
import { readJsonObject } from "../http";
import { checkMetaConnection, recentMetaLog, sendMetaEvent, trackingSettings, type TrackingSettings } from "../meta";
import { encryptSecret, saveSetting } from "../settings-store";

// Admin → Analytics and Admin → Advertising. Mounted inside adminRoutes, so
// only ADMIN_EMAILS reach them (everyone else gets "not found"). Tokens go
// in and are never sent back out: the page only learns whether one is set.

export const adminInsightsRoutes = new Hono<{ Variables: { adminEmail: string } }>();

const publicUrl = () => (process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? "https://theinnerpause.com").replace(/\/$/, "");

// ------------------------------------------------------------------ analytics

adminInsightsRoutes.get("/analytics", async (c) => {
  const filters = parseReportFilters(c.req.query());
  if ("error" in filters) return c.json({ error: filters.error }, 400);
  return c.json(await buildAnalyticsReport(filters));
});

adminInsightsRoutes.get("/analytics.csv", async (c) => {
  const filters = parseReportFilters(c.req.query());
  if ("error" in filters) return c.json({ error: filters.error }, 400);
  const csv = analyticsCsv(await buildAnalyticsReport(filters));
  return c.body(csv, 200, {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="inner-pause-analytics-${filters.fromDate}-to-${filters.toDate}.csv"`,
    "Cache-Control": "no-store",
  });
});

// ------------------------------------------------------------------ advertising

function publicSettings(settings: TrackingSettings) {
  const { capiTokenSealed, marketingTokenSealed, ...rest } = settings;
  return { ...rest, capiTokenSet: Boolean(capiTokenSealed), marketingTokenSet: Boolean(marketingTokenSealed) };
}

async function advertisingState() {
  const settings = await trackingSettings();
  const log = await recentMetaLog(20).catch(() => []);
  return {
    settings: publicSettings(settings),
    // Every event Meta could get, and which of our own events it stands for.
    events: META_EVENTS.map((event) => ({ event, from: META_EVENT_MAP[event] })),
    log: log.map((entry) => ({
      at: entry.at.toISOString(),
      event: entry.event,
      ok: entry.ok,
      status: entry.status ?? null,
      detail: entry.detail ?? null,
      test: entry.test === true,
    })),
  };
}

adminInsightsRoutes.get("/advertising", async (c) => c.json(await advertisingState()));

const PIXEL_ID = /^\d{5,20}$/;
const AD_ACCOUNT = /^(act_)?\d{5,25}$/;
const TEST_CODE = /^[A-Za-z0-9]{1,40}$/;
const TOKEN = /^[A-Za-z0-9_|.-]{20,500}$/;

/** Checks and applies a change from the Advertising form. Returns the new settings or what's wrong. */
export function applyAdvertisingChange(current: TrackingSettings, body: Record<string, unknown>): { value: TrackingSettings } | { error: string } {
  const next: TrackingSettings = { ...current };
  const flag = (key: "enabled" | "consentRequired" | "sendHashedEmail") => {
    if (body[key] === undefined) return null;
    if (typeof body[key] !== "boolean") return `${key} must be true or false.`;
    next[key] = body[key] as boolean;
    return null;
  };
  for (const key of ["enabled", "consentRequired", "sendHashedEmail"] as const) {
    const problem = flag(key);
    if (problem) return { error: problem };
  }
  if (body.pixelId !== undefined) {
    const value = typeof body.pixelId === "string" ? body.pixelId.trim() : "";
    if (value && !PIXEL_ID.test(value)) return { error: "The Pixel id is a number of 5 to 20 digits (Events Manager → Data sources)." };
    next.pixelId = value;
  }
  if (body.testEventCode !== undefined) {
    const value = typeof body.testEventCode === "string" ? body.testEventCode.trim() : "";
    if (value && !TEST_CODE.test(value)) return { error: "The Test Event Code is letters and numbers, like TEST12345." };
    next.testEventCode = value;
  }
  if (body.adAccountId !== undefined) {
    const value = typeof body.adAccountId === "string" ? body.adAccountId.trim() : "";
    if (value && !AD_ACCOUNT.test(value)) return { error: "The ad account id is a number, with or without act_ in front." };
    next.adAccountId = value;
  }
  if (body.permittedEvents !== undefined) {
    if (!Array.isArray(body.permittedEvents) || !body.permittedEvents.every((event) => META_EVENTS.includes(event as MetaEventName))) {
      return { error: "Unknown Meta event." };
    }
    next.permittedEvents = [...new Set(body.permittedEvents as MetaEventName[])];
  }
  // Tokens: a new value replaces the old one; empty leaves it; clear removes it.
  for (const [field, sealed, clear] of [
    ["capiToken", "capiTokenSealed", "clearCapiToken"],
    ["marketingToken", "marketingTokenSealed", "clearMarketingToken"],
  ] as const) {
    if (body[clear] === true) delete next[sealed];
    const value = typeof body[field] === "string" ? (body[field] as string).trim() : "";
    if (value) {
      if (!TOKEN.test(value)) return { error: "That doesn't look like a Meta access token." };
      next[sealed] = encryptSecret(value);
    }
  }
  if (next.enabled && !PIXEL_ID.test(next.pixelId)) return { error: "Add the Pixel id before switching Meta on." };
  return { value: next };
}

adminInsightsRoutes.put("/advertising", async (c) => {
  const body = await readJsonObject(c);
  if (!body) return c.json({ error: "Invalid request." }, 400);
  const result = applyAdvertisingChange(await trackingSettings(), body);
  if ("error" in result) return c.json({ error: result.error }, 400);
  await saveSetting("tracking", result.value, c.get("adminEmail"));
  return c.json(await advertisingState());
});

adminInsightsRoutes.post("/advertising/check", async (c) => c.json(await checkMetaConnection()));

/** Sends one PageView under the Test Event Code, so it shows in Events Manager → Test events and nowhere else. */
adminInsightsRoutes.post("/advertising/test", async (c) => {
  const result = await sendMetaEvent({
    event: "PageView",
    eventId: `admin-test-${Date.now()}`,
    sourceUrl: `${publicUrl()}/welcome`,
    test: true,
    wait: true,
  });
  return c.json({ sent: result.sent, reason: result.reason ?? null, at: indiaDate(new Date()) });
});
