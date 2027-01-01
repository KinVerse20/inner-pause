import {
  FUNNEL_STEPS,
  FUNNEL_VARIANTS,
  funnelVariantOf,
  isFunnelSessionId,
  isFunnelStep,
  type FunnelStep,
  type FunnelVariant,
} from "@inner-pause/shared";
import type { Collection } from "mongodb";

import { getDb } from "./mongo";

// The ad funnel's server counts (shared/src/funnel.ts). A record is the step,
// when, the landing version and the browser's random funnel id (kept only
// for this, not the analytics anonId, so it never joins an account). One
// record per step per session: a unique index, so refreshes and replays add
// nothing. Sign up, checkout and purchase are recorded here by the server
// with the funnel id the app sent along, and no account id is stored.

export interface FunnelDocument {
  step: FunnelStep;
  at: Date;
  variant: FunnelVariant;
  sid: string;
}

export interface FunnelSession {
  sid: string;
  variant: FunnelVariant;
}

let indexesReady = false;

export async function funnelCollection(): Promise<Collection<FunnelDocument>> {
  const funnel = (await getDb()).collection<FunnelDocument>("funnel");
  if (!indexesReady) {
    await funnel.createIndex({ sid: 1, step: 1 }, { unique: true });
    await funnel.createIndex({ step: 1, at: 1 });
    indexesReady = true;
  }
  return funnel;
}

/** The `funnel` field the app sends ({ sid, variant }), checked; null if missing or malformed. */
export function funnelSessionOf(input: unknown): FunnelSession | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  if (!isFunnelSessionId(raw.sid)) return null;
  return { sid: raw.sid, variant: funnelVariantOf(raw.variant) };
}

/** Counts a step once for this session. True if it was new. Never throws (it must not fail the request it rides on). */
export async function recordFunnelStep(step: unknown, session: FunnelSession | null, now = new Date()): Promise<boolean> {
  if (!session || !isFunnelStep(step)) return false;
  try {
    const result = await (await funnelCollection()).updateOne(
      { sid: session.sid, step },
      { $setOnInsert: { sid: session.sid, step, variant: session.variant, at: now } },
      { upsert: true },
    );
    return result.upsertedCount === 1;
  } catch (error) {
    // Two tabs at once: the unique index keeps one; anything else is logged, not thrown.
    if ((error as { code?: number }).code !== 11000) console.error("[funnel] couldn't record", step, error instanceof Error ? error.message : error);
    return false;
  }
}

export interface FunnelRow {
  step: FunnelStep;
  total: number;
  byVariant: Record<FunnelVariant, number>;
  /** Percent of the step before it (all versions), null for the first or when the one before is 0. */
  fromPrevious: number | null;
}

export interface FunnelReport {
  since: string;
  until: string;
  rows: FunnelRow[];
}

const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : null);

/** Each step's sessions since `since`, split by version, with step-to-step conversion. */
export async function funnelReport(since: Date, until = new Date()): Promise<FunnelReport> {
  const grouped = await (await funnelCollection())
    .aggregate<{ _id: { step: FunnelStep; variant: FunnelVariant }; count: number }>([
      { $match: { at: { $gte: since, $lt: until } } },
      { $group: { _id: { step: "$step", variant: "$variant" }, count: { $sum: 1 } } },
    ])
    .toArray();
  const rows: FunnelRow[] = [];
  for (const step of FUNNEL_STEPS) {
    const byVariant = Object.fromEntries(FUNNEL_VARIANTS.map((variant) => [variant, 0])) as Record<FunnelVariant, number>;
    for (const entry of grouped) if (entry._id.step === step) byVariant[funnelVariantOf(entry._id.variant)] += entry.count;
    const total = FUNNEL_VARIANTS.reduce((sum, variant) => sum + byVariant[variant], 0);
    const previous = rows.at(-1);
    rows.push({ step, total, byVariant, fromPrevious: previous ? percent(total, previous.total) : null });
  }
  return { since: since.toISOString(), until: until.toISOString(), rows };
}

/** The report as a plain text table (the script and the admin endpoint's ?format=text). */
export function formatFunnelReport(report: FunnelReport): string {
  const head = ["Step", "Total", "A1", "B1", "Generic", "From previous"];
  const lines = report.rows.map((row) => [
    row.step,
    String(row.total),
    String(row.byVariant.v_a1),
    String(row.byVariant.v_b1),
    String(row.byVariant.v_generic),
    row.fromPrevious === null ? "" : `${row.fromPrevious}%`,
  ]);
  const widths = head.map((title, index) => Math.max(title.length, ...lines.map((line) => line[index].length)));
  const render = (cells: string[]) => cells.map((cell, index) => (index === 0 ? cell.padEnd(widths[index]) : cell.padStart(widths[index]))).join("  ");
  const ist = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
  return [`Funnel from ${ist(report.since)} to ${ist(report.until)} IST (sessions per step)`, render(head), ...lines.map(render)].join("\n");
}

// Before the funnel store (28 Dec 2026 to its deploy), the same steps can be
// estimated from the first-party events (events-store.ts): sessions per
// event name (the analytics anonId, or the account for server events). Close
// but not the same: calm_start there is "played 10 seconds", completion
// includes Pauses ended early, payment_failed only counts a failed checkout
// that was then closed.
const ESTIMATE_FROM: Record<FunnelStep, { name: string; progress?: number; from?: string }> = {
  landing_view: { name: "landing_view", from: "welcome" },
  calm_start: { name: "guest_pause_started" },
  progress_25: { name: "guest_pause_progress", progress: 25 },
  progress_50: { name: "guest_pause_progress", progress: 50 },
  progress_75: { name: "guest_pause_progress", progress: 75 },
  completion: { name: "guest_pause_completed" },
  signup_view: { name: "sign_up_started" },
  registration: { name: "sign_up" },
  price_view: { name: "pass_viewed" },
  checkout_open: { name: "checkout_opened" },
  payment_failed: { name: "checkout_failed" },
  purchase: { name: "purchase" },
};

const UTM_TO_VARIANT: Record<string, FunnelVariant> = { a1_curled_toes_396: "v_a1", b1_clenched_jaw_417: "v_b1" };

/** The funnel estimated from the older events, for the days before the funnel store. */
export async function funnelEstimateFromEvents(since: Date, until = new Date()): Promise<FunnelReport> {
  const events = (await getDb()).collection("events");
  const rows: FunnelRow[] = [];
  for (const step of FUNNEL_STEPS) {
    const source = ESTIMATE_FROM[step];
    const match: Record<string, unknown> = { name: source.name, at: { $gte: since, $lt: until } };
    if (source.progress) match["props.progress"] = source.progress;
    if (source.from) match["props.from"] = source.from;
    const grouped = await events
      .aggregate<{ _id: { who: unknown; variant: unknown; content: unknown } }>([
        { $match: match },
        { $group: { _id: { who: { $ifNull: ["$anonId", "$userId"] }, variant: "$props.variant", content: { $toLower: { $ifNull: ["$utm.content", ""] } } } } },
      ])
      .toArray();
    const byVariant = Object.fromEntries(FUNNEL_VARIANTS.map((variant) => [variant, 0])) as Record<FunnelVariant, number>;
    const seen = new Set<string>();
    for (const { _id } of grouped) {
      const key = String(_id.who);
      if (seen.has(key)) continue;
      seen.add(key);
      const variant = typeof _id.variant === "string" ? funnelVariantOf(_id.variant) : (UTM_TO_VARIANT[String(_id.content)] ?? "v_generic");
      byVariant[variant] += 1;
    }
    const total = seen.size;
    const previous = rows.at(-1);
    rows.push({ step, total, byVariant, fromPrevious: previous ? percent(total, previous.total) : null });
  }
  return { since: since.toISOString(), until: until.toISOString(), rows };
}
