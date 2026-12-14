import { createHash } from "node:crypto";

import { META_EVENTS, type MetaEventName } from "@inner-pause/shared";

import { getDb } from "./mongo";
import { decryptSecret, getSetting } from "./settings-store";

// Meta (Instagram ads) for a website: the Pixel in the browser and the
// Conversions API from here, both sending the same event with the same
// event id so Meta counts it once. Inner Pause is a wellness app, so this is
// deliberately narrow (shared/src/analytics.ts META_EVENT_MAP): only landing,
// sign up, the Pass page, checkout and purchase, each switchable off, and
// nothing about Pauses, feelings or anything anyone writes. No email is sent
// unless the admin turns on hashed email matching. Nothing is sent for a
// person who hasn't allowed it when consent is required (the default).
//
// Set in Admin → Advertising (settings-store.ts, id "tracking"). Before
// switching it on, check Meta's Business Tools terms and the data source
// category Meta assigns (health and wellness sites may be limited to fewer
// events): switch off any event Meta doesn't allow.

const GRAPH = (process.env.META_GRAPH_BASE ?? "https://graph.facebook.com/v21.0").replace(/\/$/, "");

export interface TrackingSettings {
  enabled: boolean;
  pixelId: string;
  /** Conversions API access token, encrypted (settings-store.ts). */
  capiTokenSealed?: string;
  /** Events Manager → Test events code, while testing; empty in normal use. */
  testEventCode: string;
  /** Ask before loading the Pixel or sending events (the cookie banner). */
  consentRequired: boolean;
  permittedEvents: MetaEventName[];
  /** Send the account's email, hashed (SHA-256), to improve matching. Off by default. */
  sendHashedEmail: boolean;
  /** For the dashboard's ad spend (Marketing API, ads_read): "act_123…" or the number. */
  adAccountId: string;
  /** A token with ads_read for ad spend, encrypted; the Conversions API token is tried when empty. */
  marketingTokenSealed?: string;
}

export const DEFAULT_TRACKING: TrackingSettings = {
  enabled: false,
  pixelId: (process.env.NEXT_PUBLIC_META_PIXEL_ID ?? process.env.META_PIXEL_ID ?? "").trim(),
  testEventCode: "",
  consentRequired: true,
  permittedEvents: ["PageView", "CompleteRegistration", "InitiateCheckout", "Purchase"],
  sendHashedEmail: false,
  adAccountId: "",
};

export async function trackingSettings(): Promise<TrackingSettings> {
  const saved = await getSetting<Partial<TrackingSettings>>("tracking");
  const merged = { ...DEFAULT_TRACKING, ...(saved ?? {}) };
  return { ...merged, permittedEvents: merged.permittedEvents.filter((event) => META_EVENTS.includes(event)) };
}

/** What the browser may know: whether the Pixel runs, its id, which events, and whether to ask first. */
export async function publicTracking() {
  const settings = await trackingSettings();
  const on = settings.enabled && /^\d{5,20}$/.test(settings.pixelId);
  return {
    meta: on ? { pixelId: settings.pixelId, events: settings.permittedEvents } : null,
    consentRequired: settings.consentRequired,
  };
}

const sha256 = (value: string) => createHash("sha256").update(value.trim().toLowerCase()).digest("hex");

/** Meta's fbc cookie value from the ad's click id and when they landed. */
export function fbcFrom(source: Record<string, string> | undefined) {
  if (!source?.fbclid) return undefined;
  const landed = Date.parse(source.landedAt ?? "");
  return `fb.1.${Number.isFinite(landed) ? landed : Date.now()}.${source.fbclid}`;
}

export interface MetaEventInput {
  event: MetaEventName;
  /** The same id the browser's Pixel used, so Meta counts the event once. */
  eventId: string;
  user?: { id: string; email?: string; marketingConsent?: boolean; signupSource?: Record<string, string> };
  request?: { ip?: string; userAgent?: string; fbp?: string; fbc?: string };
  /** value and currency for checkout and purchase; nothing else. */
  money?: { value: number; currency: "INR" };
  /** A public page: never an address inside the app. */
  sourceUrl: string;
  /** Answer from Meta (for the admin's test button). Default: send in the background. */
  wait?: boolean;
  /** Admin test: send even with the event off, under the test code. */
  test?: boolean;
}

interface LogDocument {
  at: Date;
  event: string;
  eventId: string;
  ok: boolean;
  status?: number;
  detail?: string;
  test?: boolean;
}

async function log(entry: LogDocument) {
  try {
    const collection = (await getDb()).collection<LogDocument>("meta_event_log");
    await collection.createIndex({ at: 1 }, { expireAfterSeconds: 14 * 24 * 60 * 60 });
    await collection.insertOne(entry);
  } catch {
    // The log is only for diagnostics.
  }
}

export async function recentMetaLog(limit = 20) {
  return (await getDb()).collection<LogDocument>("meta_event_log").find({}).sort({ at: -1 }).limit(limit).toArray();
}

/**
 * Sends one event to the Conversions API, if Meta is on, the event is
 * allowed, there's a token, and (when consent is required) the person
 * allowed it. Returns why it wasn't sent, or Meta's answer when waited for.
 */
export async function sendMetaEvent(input: MetaEventInput): Promise<{ sent: boolean; reason?: string; response?: unknown }> {
  // Never in the way of what it measures (a sign up, a payment).
  try {
    return await sendMetaEventUnchecked(input);
  } catch (error) {
    return { sent: false, reason: error instanceof Error ? error.message : "failed" };
  }
}

async function sendMetaEventUnchecked(input: MetaEventInput): Promise<{ sent: boolean; reason?: string; response?: unknown }> {
  const settings = await trackingSettings();
  const token = decryptSecret(settings.capiTokenSealed);
  if (!settings.enabled && !input.test) return { sent: false, reason: "Meta is off" };
  if (!settings.pixelId || !token) return { sent: false, reason: "Pixel id or Conversions API token missing" };
  if (!input.test && !settings.permittedEvents.includes(input.event)) return { sent: false, reason: `${input.event} is switched off` };
  if (!input.test && settings.consentRequired && !input.user?.marketingConsent) return { sent: false, reason: "no consent" };
  // A test without Meta's test code would count as a real event.
  if (input.test && !settings.testEventCode) return { sent: false, reason: "Set the Test Event Code (Events Manager → Test events) first" };

  const userData: Record<string, unknown> = {};
  if (input.user?.id) userData.external_id = [sha256(input.user.id)];
  if (settings.sendHashedEmail && input.user?.email) userData.em = [sha256(input.user.email)];
  if (input.request?.ip && input.request.ip !== "local") userData.client_ip_address = input.request.ip;
  if (input.request?.userAgent) userData.client_user_agent = input.request.userAgent;
  if (input.request?.fbp) userData.fbp = input.request.fbp;
  const fbc = input.request?.fbc ?? fbcFrom(input.user?.signupSource);
  if (fbc) userData.fbc = fbc;

  const body = {
    data: [
      {
        event_name: input.event,
        event_time: Math.floor(Date.now() / 1000),
        event_id: input.eventId,
        action_source: "website",
        event_source_url: input.sourceUrl,
        user_data: userData,
        ...(input.money ? { custom_data: { value: input.money.value, currency: input.money.currency } } : {}),
      },
    ],
    ...(settings.testEventCode ? { test_event_code: settings.testEventCode } : {}),
  };

  const send = async () => {
    try {
      const response = await fetch(`${GRAPH}/${settings.pixelId}/events?access_token=${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      });
      const answer = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
      await log({ at: new Date(), event: input.event, eventId: input.eventId, ok: response.ok, status: response.status, detail: answer.error?.message?.slice(0, 300), test: input.test });
      return { sent: response.ok, response: answer, ...(response.ok ? {} : { reason: answer.error?.message ?? `HTTP ${response.status}` }) };
    } catch (error) {
      const reason = error instanceof Error ? error.message : "network error";
      await log({ at: new Date(), event: input.event, eventId: input.eventId, ok: false, detail: reason, test: input.test });
      return { sent: false, reason };
    }
  };

  if (input.wait) return send();
  void send();
  return { sent: true };
}

export interface AdInsightRow {
  date: string;
  campaign: string;
  adset: string;
  ad: string;
  spend: number;
  impressions: number;
  clicks: number;
  /** The ad account's currency (spend is in it). */
  currency: string;
}

/**
 * Ad spend and clicks per ad per day from the Marketing API (needs a token
 * with ads_read for the ad account). Null when it isn't set up or Meta
 * refuses: the dashboard then shows spend as unavailable, never zero.
 */
export async function fetchAdInsights(since: string, until: string): Promise<{ rows: AdInsightRow[] } | { error: string }> {
  const settings = await trackingSettings();
  const token = decryptSecret(settings.marketingTokenSealed) || decryptSecret(settings.capiTokenSealed);
  const account = settings.adAccountId.replace(/^act_/, "");
  if (!account || !token) return { error: "Ad account or token not set (Admin → Advertising)." };
  const params = new URLSearchParams({
    level: "ad",
    fields: "campaign_name,adset_name,ad_name,spend,impressions,clicks,account_currency",
    time_range: JSON.stringify({ since, until }),
    time_increment: "1",
    limit: "500",
    access_token: token,
  });
  try {
    const rows: AdInsightRow[] = [];
    let url: string | null = `${GRAPH}/act_${account}/insights?${params}`;
    for (let page = 0; url && page < 20; page += 1) {
      const response: Response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      const answer = (await response.json()) as {
        data?: Array<Record<string, string>>;
        paging?: { next?: string };
        error?: { message?: string };
      };
      if (!response.ok) return { error: answer.error?.message ?? `Meta answered HTTP ${response.status}` };
      for (const row of answer.data ?? []) {
        rows.push({
          date: row.date_start,
          campaign: row.campaign_name ?? "",
          adset: row.adset_name ?? "",
          ad: row.ad_name ?? "",
          spend: Number(row.spend ?? 0),
          impressions: Number(row.impressions ?? 0),
          clicks: Number(row.clicks ?? 0),
          currency: row.account_currency ?? "INR",
        });
      }
      url = answer.paging?.next ?? null;
    }
    return { rows };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Couldn't reach Meta." };
  }
}

export interface ConnectionCheck {
  pixel: { ok: boolean; detail: string };
  adAccount: { ok: boolean; detail: string } | null;
}

/**
 * Admin → Advertising → "Check connection": asks Meta whether the Pixel id
 * and token work together, and whether the ad account can be read for spend.
 * Sends no event.
 */
export async function checkMetaConnection(): Promise<ConnectionCheck> {
  const settings = await trackingSettings();
  const capiToken = decryptSecret(settings.capiTokenSealed);
  const ask = async (path: string, fields: string, token: string) => {
    try {
      const response = await fetch(`${GRAPH}/${path}?fields=${fields}&access_token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(10_000) });
      const answer = (await response.json().catch(() => ({}))) as Record<string, unknown> & { error?: { message?: string } };
      return response.ok ? { ok: true as const, answer } : { ok: false as const, detail: answer.error?.message ?? `Meta answered HTTP ${response.status}` };
    } catch (error) {
      return { ok: false as const, detail: error instanceof Error ? error.message : "Couldn't reach Meta." };
    }
  };

  let pixel: ConnectionCheck["pixel"];
  if (!/^\d{5,20}$/.test(settings.pixelId)) pixel = { ok: false, detail: "No Pixel id yet." };
  else if (!capiToken) pixel = { ok: false, detail: "No Conversions API token yet." };
  else {
    const result = await ask(settings.pixelId, "name,last_fired_time", capiToken);
    pixel = result.ok
      ? { ok: true, detail: `Connected to "${String(result.answer.name ?? settings.pixelId)}"${result.answer.last_fired_time ? `, last event ${String(result.answer.last_fired_time)}` : ", no events received yet"}.` }
      : { ok: false, detail: result.detail };
  }

  let adAccount: ConnectionCheck["adAccount"] = null;
  const account = settings.adAccountId.replace(/^act_/, "");
  if (account) {
    const token = decryptSecret(settings.marketingTokenSealed) || capiToken;
    if (!token) adAccount = { ok: false, detail: "No token to read ad spend with." };
    else {
      const result = await ask(`act_${account}`, "name,currency,account_status", token);
      adAccount = result.ok
        ? { ok: true, detail: `Can read "${String(result.answer.name ?? account)}" (${String(result.answer.currency ?? "")}).` }
        : { ok: false, detail: result.detail };
    }
  }
  return { pixel, adAccount };
}
