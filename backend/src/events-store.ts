import { ANALYTICS_PROPS, isAnalyticsEvent, type AnalyticsEventName } from "@inner-pause/shared";
import type { Collection, ObjectId } from "mongodb";

import { getDb } from "./mongo";

// First-party analytics: the funnel from an ad to a paying listener, kept on
// our own database (no third party). An event is a name from the shared list
// (shared/src/analytics.ts), a few short labels or numbers, where the visit
// came from (utm tags), and the kind of device. Never what anyone wrote,
// said or felt, never an email or a name. Visits before sign up are joined to
// the account by a random id the app keeps on the device (anonId). Events
// are deleted after RETENTION_DAYS.

export const RETENTION_DAYS = 395;

export interface EventContext {
  /** The random id this browser keeps (lib/analytics.ts). */
  anonId?: string;
  userId?: ObjectId | null;
  utm?: Partial<Record<"source" | "medium" | "campaign" | "content" | "term", string>>;
  /** Came from a paid ad: a Meta click id or utm_medium cpc/paid. */
  paid?: boolean;
  platform?: "ios" | "android" | "desktop" | "other";
  browser?: string;
  /** Opened as the installed app. */
  standalone?: boolean;
  /** "instagram" / "facebook" when opened in that app's own browser. */
  inApp?: string;
}

export interface EventDocument extends Omit<EventContext, "userId"> {
  name: AnalyticsEventName;
  at: Date;
  userId?: ObjectId;
  props?: Record<string, string | number | boolean>;
  /** Where it was counted: the app sent it, or the server saw it happen. */
  by: "app" | "server";
}

let indexesReady = false;

export async function eventsCollection(): Promise<Collection<EventDocument>> {
  const events = (await getDb()).collection<EventDocument>("events");
  if (!indexesReady) {
    await events.createIndex({ at: 1 }, { expireAfterSeconds: RETENTION_DAYS * 24 * 60 * 60 });
    await events.createIndex({ name: 1, at: 1 });
    await events.createIndex({ userId: 1, at: 1 });
    await events.createIndex({ anonId: 1, at: 1 });
    indexesReady = true;
  }
  return events;
}

const label = (value: unknown, max = 60) => (typeof value === "string" ? value.trim().slice(0, max) : undefined);

/** Only the shared props, as short labels, finite numbers or booleans. */
export function cleanProps(input: unknown): Record<string, string | number | boolean> | undefined {
  if (!input || typeof input !== "object" || Array.isArray(input)) return undefined;
  const out: Record<string, string | number | boolean> = {};
  for (const key of ANALYTICS_PROPS) {
    const value = (input as Record<string, unknown>)[key];
    if (typeof value === "boolean") out[key] = value;
    else if (typeof value === "number" && Number.isFinite(value)) out[key] = value;
    else if (typeof value === "string" && /^[\w .:/-]{1,60}$/.test(value)) out[key] = value;
  }
  return Object.keys(out).length ? out : undefined;
}

/** The visit's context from the app, checked and trimmed. */
export function cleanContext(input: unknown): Omit<EventContext, "userId"> {
  if (!input || typeof input !== "object") return {};
  const raw = input as Record<string, unknown>;
  const utmRaw = (raw.utm && typeof raw.utm === "object" ? raw.utm : {}) as Record<string, unknown>;
  const utm = Object.fromEntries(
    (["source", "medium", "campaign", "content", "term"] as const).map((key) => [key, label(utmRaw[key], 100)]).filter(([, value]) => value),
  ) as EventContext["utm"];
  const platform = raw.platform === "ios" || raw.platform === "android" || raw.platform === "desktop" ? raw.platform : "other";
  const anonId = typeof raw.anonId === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(raw.anonId) ? raw.anonId : undefined;
  return {
    ...(anonId ? { anonId } : {}),
    ...(utm && Object.keys(utm).length ? { utm } : {}),
    paid: raw.paid === true,
    platform,
    browser: label(raw.browser, 20),
    standalone: raw.standalone === true,
    ...(label(raw.inApp, 20) ? { inApp: label(raw.inApp, 20) } : {}),
  };
}

/** Records events. Unknown names are dropped, not stored. */
export async function recordEvents(
  items: Array<{ name: unknown; props?: unknown; at?: unknown }>,
  context: EventContext,
  by: EventDocument["by"] = "app",
  now = new Date(),
) {
  const docs: EventDocument[] = [];
  for (const item of items.slice(0, 25)) {
    if (!isAnalyticsEvent(item.name)) continue;
    // A queued event may be a little old (sent when back online), never from the future.
    const at = typeof item.at === "string" && Date.parse(item.at) <= now.getTime() && now.getTime() - Date.parse(item.at) < 7 * 24 * 60 * 60 * 1000 ? new Date(item.at) : now;
    const props = cleanProps(item.props);
    const { userId, ...rest } = context;
    docs.push({ name: item.name, at, by, ...rest, ...(userId ? { userId } : {}), ...(props ? { props } : {}) });
  }
  if (docs.length) await (await eventsCollection()).insertMany(docs);
  return docs.length;
}

/** One event the server saw happen (a sign up, a payment): never fails the request it belongs to. */
export async function recordServerEvent(name: AnalyticsEventName, context: EventContext, props?: Record<string, string | number | boolean>) {
  try {
    await recordEvents([{ name, props }], context, "server");
  } catch (error) {
    console.error("[events] couldn't record", name, error instanceof Error ? error.message : error);
  }
}
