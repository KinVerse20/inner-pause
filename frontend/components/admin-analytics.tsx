"use client";

import { useCallback, useEffect, useState } from "react";

import { apiFetch, apiUrl } from "@/lib/api";

// Admin → Analytics (backend/src/analytics-report.ts): sections A to G from
// Inner Pause's own records and, when set up, Meta's ad spend. A number the
// server can't know arrives as null and shows as "Unavailable" with why,
// never as 0. Charts are single-series bars in the accent colour with their
// values written on them; every chart has its numbers in a table or the CSV.

type Format = "count" | "inr" | "percent" | "ratio";
interface Metric {
  id: string;
  label: string;
  value: number | null;
  format: Format;
  note?: string;
}
interface CampaignRow {
  key: string;
  visitors: number;
  registrations: number;
  freePausesCompleted: number;
  paidUsers: number;
  revenue: number;
  spend: number | null;
  clicks: number | null;
  costPerRegistration: number | null;
  roas: number | null;
}
interface Stage {
  id: string;
  label: string;
  count: number | null;
  conversion: number | null;
  dropOff: number | null;
  note?: string;
}
interface Point {
  period: string;
  revenue: number;
  newRevenue: number;
  renewalRevenue: number;
  orders: number;
}
interface Report {
  generatedAt: string;
  filters: { from: string; to: string; campaign: string | null; device: string | null; cohort: string };
  campaigns: string[];
  overview: Metric[];
  acquisition: { metrics: Metric[]; sources: Array<{ source: string; visitors: number; paidVisitors: number }>; campaigns: CampaignRow[]; ads: CampaignRow[]; spendStatus: { available: boolean; note: string } };
  funnel: { stages: Stage[]; conversions: Metric[]; install: Metric[]; note: string };
  pwa: { metrics: Metric[]; platforms: Array<{ key: string; visitors: number }>; browsers: Array<{ key: string; visitors: number }> };
  engagement: Metric[];
  revenue: { metrics: Metric[]; daily: Point[]; weekly: Point[]; monthly: Point[] };
  notifications: Metric[];
}

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
const count = new Intl.NumberFormat("en-IN");

function show(value: number | null, format: Format) {
  if (value === null) return "Unavailable";
  if (format === "inr") return inr.format(value);
  if (format === "percent") return `${value}%`;
  if (format === "ratio") return `${value}×`;
  return count.format(value);
}

const money = (value: number | null) => (value === null ? "Unavailable" : inr.format(value));

const indiaToday = () => new Date(Date.now() + 330 * 60 * 1000).toISOString().slice(0, 10);
const daysBefore = (day: string, days: number) => new Date(Date.parse(day) - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

interface Filters {
  from: string;
  to: string;
  campaign: string;
  device: string;
  cohort: string;
}

const query = (filters: Filters) =>
  new URLSearchParams(Object.entries(filters).filter(([, value]) => value) as Array<[string, string]>).toString();

/** One part of the report. The summary is open; the rest fold away until needed. */
function Section({ letter, title, children, note, open = false }: { letter: string; title: string; children: React.ReactNode; note?: string; open?: boolean }) {
  return (
    <details open={open} className="group rounded-[var(--ds-radius-lg,20px)]" style={{ background: "var(--ds-surface)" }} aria-labelledby={`section-${letter}`}>
      <summary className="ds-tap flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 sm:px-5 [&::-webkit-details-marker]:hidden">
        <h2 id={`section-${letter}`} className="text-[1.02rem] font-semibold">
          {title}
        </h2>
        <span aria-hidden="true" className="text-[1.1rem] transition-transform group-open:rotate-90" style={{ color: "var(--ds-text-muted)" }}>
          ›
        </span>
      </summary>
      <div className="space-y-3 px-4 pb-4 sm:px-5 sm:pb-5">
        {note ? (
          <p className="text-[0.8rem]" style={{ color: "var(--ds-text-secondary)" }}>
            {note}
          </p>
        ) : null}
        {children}
      </div>
    </details>
  );
}

function Tiles({ metrics }: { metrics: Metric[] }) {
  return (
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      {metrics.map((item) => (
        <div key={item.id} className="rounded-[var(--ds-radius-md)] border px-3 py-2.5" style={{ borderColor: "var(--ds-border)" }}>
          <p className="text-[0.75rem]" style={{ color: "var(--ds-text-secondary)" }}>
            {item.label}
          </p>
          <p className="mt-0.5 text-[1.2rem] font-semibold tabular-nums" style={item.value === null ? { color: "var(--ds-text-muted)", fontSize: "0.95rem" } : undefined}>
            {show(item.value, item.format)}
          </p>
          {item.note ? (
            <p className="mt-0.5 text-[0.7rem] leading-snug" style={{ color: "var(--ds-text-muted)" }}>
              {item.note}
            </p>
          ) : null}
        </div>
      ))}
    </div>
  );
}

/** Horizontal bars, one series: label, a thin bar from the left, the value written at its end. */
function Bars({ rows, label }: { rows: Array<{ key: string; value: number | null; detail?: string }>; label: string }) {
  const max = Math.max(1, ...rows.map((row) => row.value ?? 0));
  if (!rows.length) {
    return (
      <p className="text-[0.85rem]" style={{ color: "var(--ds-text-muted)" }}>
        Nothing recorded in this range.
      </p>
    );
  }
  return (
    <ul className="space-y-2" aria-label={label}>
      {rows.map((row) => (
        <li key={row.key} className="grid grid-cols-[minmax(6rem,9rem)_1fr] items-center gap-3 text-[0.82rem]">
          <span className="truncate" title={row.key}>
            {row.key}
          </span>
          <span className="flex items-center gap-2">
            {row.value === null ? (
              <span style={{ color: "var(--ds-text-muted)" }}>Unavailable</span>
            ) : (
              <>
                <span
                  aria-hidden
                  className="h-3 rounded-r-[4px]"
                  style={{ width: `${Math.max(row.value ? 2 : 0, (row.value / max) * 100)}%`, maxWidth: "calc(100% - 7rem)", background: "var(--ds-accent)" }}
                />
                <span className="whitespace-nowrap tabular-nums">
                  {count.format(row.value)}
                  {row.detail ? <span style={{ color: "var(--ds-text-muted)" }}> {row.detail}</span> : null}
                </span>
              </>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Daily revenue as thin vertical bars with a hover/focus tooltip; the numbers are also in the table and CSV. */
function RevenueChart({ points }: { points: Point[] }) {
  const [hover, setHover] = useState<number | null>(null);
  if (!points.length) {
    return (
      <p className="text-[0.85rem]" style={{ color: "var(--ds-text-muted)" }}>
        No payments in this range.
      </p>
    );
  }
  const max = Math.max(...points.map((point) => point.revenue));
  const active = hover === null ? null : points[hover];
  return (
    <div className="space-y-1">
      <div className="relative flex h-36 items-end gap-[2px] border-b" style={{ borderColor: "var(--ds-border)" }} role="img" aria-label="Revenue by day">
        {points.map((point, index) => (
          <button
            key={point.period}
            type="button"
            className="flex h-full min-w-[6px] flex-1 items-end focus:outline-none"
            onMouseEnter={() => setHover(index)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(index)}
            onBlur={() => setHover(null)}
            aria-label={`${point.period}: ${inr.format(point.revenue)}`}
          >
            <span className="block w-full rounded-t-[4px]" style={{ height: `${(point.revenue / max) * 100}%`, background: "var(--ds-accent)", opacity: hover === null || hover === index ? 1 : 0.55 }} />
          </button>
        ))}
        {active ? (
          <div className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2 rounded-[var(--ds-radius-md)] border px-3 py-2 text-[0.78rem] shadow-sm" style={{ background: "var(--ds-bg)", borderColor: "var(--ds-border)" }}>
            <p className="font-semibold">{active.period}</p>
            <p className="tabular-nums">
              {inr.format(active.revenue)} · {active.orders} payment{active.orders === 1 ? "" : "s"}
            </p>
            <p className="tabular-nums" style={{ color: "var(--ds-text-secondary)" }}>
              New {inr.format(active.newRevenue)} · Renewal {inr.format(active.renewalRevenue)}
            </p>
          </div>
        ) : null}
      </div>
      <div className="flex justify-between text-[0.7rem]" style={{ color: "var(--ds-text-muted)" }}>
        <span>{points[0].period}</span>
        <span>{points.at(-1)!.period}</span>
      </div>
    </div>
  );
}

function SeriesTable({ title, points }: { title: string; points: Point[] }) {
  if (!points.length) return null;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[0.8rem] tabular-nums">
        <caption className="pb-1 text-left text-[0.8rem] font-semibold">{title}</caption>
        <thead style={{ color: "var(--ds-text-secondary)" }}>
          <tr>
            <th className="py-1 pr-3 font-medium">Period</th>
            <th className="py-1 pr-3 font-medium">Revenue</th>
            <th className="py-1 pr-3 font-medium">New</th>
            <th className="py-1 pr-3 font-medium">Renewal</th>
            <th className="py-1 font-medium">Payments</th>
          </tr>
        </thead>
        <tbody>
          {points.map((point) => (
            <tr key={point.period} className="border-t" style={{ borderColor: "var(--ds-border)" }}>
              <td className="py-1 pr-3">{point.period}</td>
              <td className="py-1 pr-3">{inr.format(point.revenue)}</td>
              <td className="py-1 pr-3">{inr.format(point.newRevenue)}</td>
              <td className="py-1 pr-3">{inr.format(point.renewalRevenue)}</td>
              <td className="py-1">{point.orders}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CampaignTable({ title, rows }: { title: string; rows: CampaignRow[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[40rem] text-left text-[0.8rem] tabular-nums">
        <caption className="pb-1 text-left text-[0.85rem] font-semibold">{title}</caption>
        <thead style={{ color: "var(--ds-text-secondary)" }}>
          <tr>
            {["Name", "Visitors", "Sign ups", "Free Pauses done", "Paid", "Revenue", "Spend", "Clicks", "Cost / sign up", "ROAS"].map((head) => (
              <th key={head} className="py-1 pr-3 font-medium">
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={10} className="py-2" style={{ color: "var(--ds-text-muted)" }}>
                Nothing recorded in this range.
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={row.key} className="border-t" style={{ borderColor: "var(--ds-border)" }}>
                <td className="max-w-[12rem] truncate py-1 pr-3" title={row.key}>
                  {row.key}
                </td>
                <td className="py-1 pr-3">{row.visitors}</td>
                <td className="py-1 pr-3">{row.registrations}</td>
                <td className="py-1 pr-3">{row.freePausesCompleted}</td>
                <td className="py-1 pr-3">{row.paidUsers}</td>
                <td className="py-1 pr-3">{inr.format(row.revenue)}</td>
                <td className="py-1 pr-3">{money(row.spend)}</td>
                <td className="py-1 pr-3">{row.clicks ?? "Unavailable"}</td>
                <td className="py-1 pr-3">{money(row.costPerRegistration)}</td>
                <td className="py-1">{row.roas === null ? "Unavailable" : `${row.roas}×`}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

function Funnel({ stages }: { stages: Stage[] }) {
  const max = Math.max(1, ...stages.map((stage) => stage.count ?? 0));
  return (
    <ol className="space-y-2.5" aria-label="Conversion funnel">
      {stages.map((stage, index) => (
        <li key={stage.id} className="text-[0.82rem]">
          <div className="flex items-baseline justify-between gap-3">
            <span>
              {index + 1}. {stage.label}
            </span>
            <span className="whitespace-nowrap tabular-nums">
              {stage.count === null ? (
                <span style={{ color: "var(--ds-text-muted)" }}>Unavailable</span>
              ) : (
                <>
                  <span className="font-semibold">{count.format(stage.count)}</span>
                  {stage.conversion !== null ? (
                    <span style={{ color: "var(--ds-text-secondary)" }}>
                      {" "}
                      · {stage.conversion}% of the step before
                    </span>
                  ) : null}
                </>
              )}
            </span>
          </div>
          {stage.count !== null ? (
            <span aria-hidden className="mt-1 block h-3 w-full">
              <span className="block h-full rounded-r-[4px]" style={{ width: `${Math.max(stage.count ? 1 : 0, (stage.count / max) * 100)}%`, background: "var(--ds-accent)" }} />
            </span>
          ) : null}
          {stage.note ? (
            <p className="mt-0.5 text-[0.7rem]" style={{ color: "var(--ds-text-muted)" }}>
              {stage.note}
            </p>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

export function AdminAnalytics() {
  const [filters, setFilters] = useState<Filters>(() => {
    const to = indiaToday();
    return { from: daysBefore(to, 29), to, campaign: "", device: "", cohort: "" };
  });
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (next: Filters) => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiFetch(`/api/admin/analytics?${query(next)}`, { cache: "no-store" });
      const body = (await response.json()) as Report & { error?: string };
      if (!response.ok) throw new Error(body.error ?? "The report couldn't be made.");
      setReport(body);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "The report couldn't be made.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(filters);
    // Only the first load is automatic; later ones follow "Show".
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const set = (key: keyof Filters) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setFilters((current) => ({ ...current, [key]: event.target.value }));
  const quick = (days: number) => {
    const next = { ...filters, to: indiaToday(), from: daysBefore(indiaToday(), days - 1) };
    setFilters(next);
    void load(next);
  };

  const field = "ds-field min-h-11 text-[0.85rem]";
  return (
    <div className="space-y-4">
      <form
        className="space-y-2 rounded-[var(--ds-radius-lg,20px)] p-4"
        style={{ background: "var(--ds-surface)" }}
        onSubmit={(event) => {
          event.preventDefault();
          void load(filters);
        }}
      >
        <div className="grid grid-cols-2 gap-2 md:grid-cols-6">
          <label className="text-[0.75rem]" style={{ color: "var(--ds-text-secondary)" }}>
            From
            <input type="date" value={filters.from} max={filters.to} onChange={set("from")} className={`${field} mt-0.5 w-full`} />
          </label>
          <label className="text-[0.75rem]" style={{ color: "var(--ds-text-secondary)" }}>
            To
            <input type="date" value={filters.to} min={filters.from} onChange={set("to")} className={`${field} mt-0.5 w-full`} />
          </label>
          <label className="text-[0.75rem]" style={{ color: "var(--ds-text-secondary)" }}>
            Campaign
            <select value={filters.campaign} onChange={set("campaign")} className={`${field} mt-0.5 w-full`}>
              <option value="">All</option>
              {(report?.campaigns ?? []).map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-[0.75rem]" style={{ color: "var(--ds-text-secondary)" }}>
            Device
            <select value={filters.device} onChange={set("device")} className={`${field} mt-0.5 w-full`}>
              <option value="">All</option>
              <option value="ios">iPhone / iPad</option>
              <option value="android">Android</option>
              <option value="desktop">Desktop</option>
            </select>
          </label>
          <label className="text-[0.75rem]" style={{ color: "var(--ds-text-secondary)" }}>
            Users
            <select value={filters.cohort} onChange={set("cohort")} className={`${field} mt-0.5 w-full`}>
              <option value="">All</option>
              <option value="new">New (signed up in range)</option>
              <option value="existing">Existing (before it)</option>
            </select>
          </label>
          <div className="flex items-end">
            <button type="submit" disabled={loading} className="ds-filled ds-tap min-h-11 w-full px-4 text-[0.9rem] disabled:opacity-55">
              {loading ? "Loading…" : "Show"}
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-1 text-[0.8rem]">
          {[7, 30, 90].map((days) => (
            <button key={days} type="button" onClick={() => quick(days)} className="ds-tap min-h-9 rounded-full border px-3" style={{ borderColor: "var(--ds-border)" }}>
              Last {days} days
            </button>
          ))}
          <a href={apiUrl(`/api/admin/analytics.csv?${query(filters)}`)} download className="ds-tap ml-auto inline-flex min-h-9 items-center font-semibold" style={{ color: "var(--ds-accent)" }}>
            Download CSV
          </a>
        </div>
      </form>

      {error ? (
        <p role="alert" className="rounded-[var(--ds-radius-md)] px-4 py-3 text-[0.88rem]" style={{ background: "var(--ds-accent-soft)" }}>
          {error}
        </p>
      ) : null}

      {report ? (
        <div className="space-y-4" aria-busy={loading}>
          <p className="text-[0.75rem]" style={{ color: "var(--ds-text-muted)" }}>
            {report.filters.from} to {report.filters.to} (India time) · made {new Date(report.generatedAt).toLocaleString("en-IN")} · admin accounts left out
          </p>
          <Section letter="A" title="Summary" open>
            <Tiles metrics={report.overview} />
          </Section>

          <Section letter="B" title="Where people come from" note={report.acquisition.spendStatus.note}>
            <Tiles metrics={report.acquisition.metrics} />
            <h3 className="pt-2 text-[0.9rem] font-semibold">Traffic sources (landing page visitors)</h3>
            <Bars label="Traffic sources" rows={report.acquisition.sources.map((row) => ({ key: row.source, value: row.visitors, detail: row.paidVisitors ? `(${row.paidVisitors} from ads)` : undefined }))} />
            <CampaignTable title="By campaign (utm_campaign)" rows={report.acquisition.campaigns} />
            <CampaignTable title="By ad (utm_content)" rows={report.acquisition.ads} />
          </Section>

          <Section letter="C" title="From visit to payment" note={report.funnel.note}>
            <Funnel stages={report.funnel.stages} />
            <Tiles metrics={report.funnel.conversions} />
            <h3 className="pt-1 text-[0.9rem] font-semibold">Installing (optional, tracked separately)</h3>
            <Tiles metrics={report.funnel.install} />
          </Section>

          <Section letter="D" title="App installs" note="Visitors are browsers seen in the range. iPhone never confirms an install, so opens as the installed app count as inferred installs.">
            <Tiles metrics={report.pwa.metrics} />
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <h3 className="text-[0.9rem] font-semibold">Devices</h3>
                <Bars label="Devices" rows={report.pwa.platforms.map((row) => ({ key: row.key, value: row.visitors }))} />
              </div>
              <div className="space-y-2">
                <h3 className="text-[0.9rem] font-semibold">Browsers</h3>
                <Bars label="Browsers" rows={report.pwa.browsers.map((row) => ({ key: row.key, value: row.visitors }))} />
              </div>
            </div>
          </Section>

          <Section letter="E" title="How people use it">
            <Tiles metrics={report.engagement} />
          </Section>

          <Section letter="F" title="Money">
            <Tiles metrics={report.revenue.metrics} />
            <RevenueChart points={report.revenue.daily} />
            <div className="grid gap-4 md:grid-cols-2">
              <SeriesTable title="By week" points={report.revenue.weekly} />
              <SeriesTable title="By month" points={report.revenue.monthly} />
            </div>
          </Section>

          <Section letter="G" title="Notifications">
            <Tiles metrics={report.notifications} />
          </Section>
        </div>
      ) : loading ? (
        <p className="py-6 text-center text-[0.9rem]" style={{ color: "var(--ds-text-muted)" }}>
          Loading
        </p>
      ) : null}
    </div>
  );
}
