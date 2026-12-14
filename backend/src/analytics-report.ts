import { ObjectId } from "mongodb";

import { adminEmails } from "./admin/admins";
import { eventsCollection, type EventDocument } from "./events-store";
import { fetchAdInsights, trackingSettings, type AdInsightRow } from "./meta";
import { getDb, usersCollection } from "./mongo";

// Admin → Analytics: the numbers behind "is Instagram bringing paying
// listeners?", built only from what Inner Pause itself recorded (accounts,
// payments, first-party events in events-store.ts, push subscriptions) and,
// when it's set up, ad spend from Meta's Marketing API. Nothing is made up:
// a number that can't be known is null, with a note saying why, and the
// page shows it as "Unavailable", never as 0. Admin accounts are left out.

export type MetricFormat = "count" | "inr" | "percent" | "ratio";

export interface Metric {
  id: string;
  label: string;
  value: number | null;
  format: MetricFormat;
  note?: string;
}

export interface ReportFilters {
  /** Start (inclusive) and end (exclusive) of the range, from India dates. */
  from: Date;
  to: Date;
  fromDate: string;
  toDate: string;
  campaign?: string;
  device?: "ios" | "android" | "desktop";
  /** People who signed up in the range ("new"), before it ("existing"), or everyone. */
  cohort: "all" | "new" | "existing";
}

const DAY = 24 * 60 * 60 * 1000;
const IST = 330 * 60 * 1000;
const MAX_RANGE_DAYS = 366;
const NO_CAMPAIGN = "(none)";
const PAID_MEDIUMS = /^(cpc|ppc|paid|paid_social|paidsocial|ads?|cpm)$/i;

/** The India calendar date of an instant. */
export const indiaDate = (date: Date) => new Date(date.getTime() + IST).toISOString().slice(0, 10);
const indiaMidnight = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - IST);

/** Reads ?from=&to=&campaign=&device=&cohort= (India dates, both ends included). Default: the last 30 days. */
export function parseReportFilters(query: Record<string, string | undefined>, now = new Date()): ReportFilters | { error: string } {
  const today = indiaDate(now);
  const isDay = (value: string | undefined) => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)));
  const toDate = isDay(query.to) ? query.to! : today;
  const fromDate = isDay(query.from) ? query.from! : indiaDate(new Date(indiaMidnight(toDate).getTime() - 29 * DAY));
  const from = indiaMidnight(fromDate);
  const to = new Date(indiaMidnight(toDate).getTime() + DAY);
  if (to <= from) return { error: "The start date must be on or before the end date." };
  if (to.getTime() - from.getTime() > MAX_RANGE_DAYS * DAY) return { error: `Choose at most ${MAX_RANGE_DAYS} days.` };
  const device = query.device === "ios" || query.device === "android" || query.device === "desktop" ? query.device : undefined;
  const campaign = query.campaign?.trim().slice(0, 100) || undefined;
  const cohort = query.cohort === "new" || query.cohort === "existing" ? query.cohort : "all";
  return { from, to, fromDate, toDate, device, campaign, cohort };
}

const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : null);
const money = (value: number) => Math.round(value * 100) / 100;
const divide = (a: number | null, b: number | null) => (a !== null && b !== null && b > 0 ? money(a / b) : null);
const metric = (id: string, label: string, value: number | null, format: MetricFormat, note?: string): Metric => ({ id, label, value, format, ...(note ? { note } : {}) });

const isPaidSource = (source?: Record<string, string>) => Boolean(source?.fbclid) || PAID_MEDIUMS.test(source?.utm_medium ?? "");
const add = <K>(map: Map<K, Set<string>>, key: K, value: string) => {
  const set = map.get(key) ?? new Set<string>();
  set.add(value);
  map.set(key, set);
};
/** Who an event is about: the account, else the browser. */
const visitorOf = (event: Pick<EventDocument, "userId" | "anonId">) => event.anonId ?? (event.userId ? `u:${event.userId.toString()}` : null);

interface UserRow {
  id: string;
  createdAt: Date;
  platform?: string;
  source?: Record<string, string>;
  paidSource: boolean;
  freePauseStartedAt?: Date;
  freePauseCompletedAt?: Date;
  trialStartedAt?: Date;
  passExpiresAt?: Date;
  passLifetime?: boolean;
  passActivatedAt?: Date;
}

interface PaidOrder {
  userId: string | null;
  amount: number;
  paidAt: Date;
  renewal: boolean;
}

export interface CampaignRow {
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

export interface FunnelStage {
  id: string;
  label: string;
  count: number | null;
  /** Of the stage before (percent). */
  conversion: number | null;
  dropOff: number | null;
  note?: string;
}

export interface SeriesPoint {
  period: string;
  revenue: number;
  newRevenue: number;
  renewalRevenue: number;
  orders: number;
}

export interface AnalyticsReport {
  generatedAt: string;
  filters: { from: string; to: string; campaign: string | null; device: string | null; cohort: string };
  campaigns: string[];
  overview: Metric[];
  acquisition: {
    metrics: Metric[];
    sources: Array<{ source: string; visitors: number; paidVisitors: number }>;
    campaigns: CampaignRow[];
    ads: CampaignRow[];
    spendStatus: { available: boolean; note: string };
  };
  funnel: { stages: FunnelStage[]; conversions: Metric[]; install: Metric[]; note: string };
  pwa: { metrics: Metric[]; platforms: Array<{ key: string; visitors: number }>; browsers: Array<{ key: string; visitors: number }> };
  engagement: Metric[];
  revenue: { metrics: Metric[]; daily: SeriesPoint[]; weekly: SeriesPoint[]; monthly: SeriesPoint[] };
  notifications: Metric[];
}

type Insights = { rows: AdInsightRow[] } | { error: string } | null;

/** Ad spend for the range, when Meta's Marketing API is set up; null when it isn't (not an error). */
async function loadInsights(filters: ReportFilters): Promise<Insights> {
  const settings = await trackingSettings();
  if (!settings.adAccountId) return null;
  return fetchAdInsights(filters.fromDate, filters.toDate);
}

export async function buildAnalyticsReport(filters: ReportFilters, now = new Date(), insights?: Insights): Promise<AnalyticsReport> {
  const db = await getDb();
  const admins = new Set(adminEmails());
  const end = new Date(Math.min(filters.to.getTime(), now.getTime()));

  // ------------------------------------------------------------ accounts
  const allUsers: UserRow[] = [];
  const adminIds = new Set<string>();
  const cursor = (await usersCollection()).find(
    {},
    {
      projection: {
        email: 1, createdAt: 1, signupPlatform: 1, signupSource: 1, freePause: 1, trialStartedAt: 1,
        passExpiresAt: 1, passLifetime: 1, passActivatedAt: 1,
      },
    },
  );
  for await (const user of cursor) {
    const id = (user._id as ObjectId).toString();
    if (admins.has(String(user.email).toLowerCase())) {
      adminIds.add(id);
      continue;
    }
    allUsers.push({
      id,
      createdAt: user.createdAt,
      platform: user.signupPlatform,
      source: user.signupSource,
      paidSource: isPaidSource(user.signupSource),
      freePauseStartedAt: user.freePause?.startedAt,
      freePauseCompletedAt: user.freePause?.completedAt,
      trialStartedAt: user.trialStartedAt,
      passExpiresAt: user.passExpiresAt,
      passLifetime: user.passLifetime,
      passActivatedAt: user.passActivatedAt,
    });
  }
  const campaignOf = (user: UserRow) => user.source?.utm_campaign || NO_CAMPAIGN;
  const inRange = (date?: Date) => Boolean(date && date >= filters.from && date < filters.to);
  // Device and campaign narrow everyone; the cohort narrows by sign-up date.
  const matching = allUsers.filter(
    (user) => (!filters.device || user.platform === filters.device) && (!filters.campaign || campaignOf(user) === filters.campaign),
  );
  const users = matching.filter((user) =>
    filters.cohort === "new" ? inRange(user.createdAt) : filters.cohort === "existing" ? user.createdAt < filters.from : true,
  );
  const allowed = new Set(users.map((user) => user.id));
  const byId = new Map(allUsers.map((user) => [user.id, user]));
  const registrants = matching.filter((user) => inRange(user.createdAt));
  const narrowed = Boolean(filters.device || filters.campaign || filters.cohort !== "all");

  // ------------------------------------------------------------ payments
  const ordersRaw = await db
    .collection<{ userId: string | null; amount: number; status: string; paidAt?: Date }>("pass_orders")
    .find({ status: "paid" }, { projection: { userId: 1, amount: 1, paidAt: 1 } })
    .sort({ paidAt: 1 })
    .toArray();
  const seenBuyer = new Set<string>();
  const orders: PaidOrder[] = [];
  for (const order of ordersRaw) {
    if (!order.paidAt) continue;
    if (order.userId && adminIds.has(order.userId)) continue;
    const renewal = order.userId ? seenBuyer.has(order.userId) : false;
    if (order.userId) seenBuyer.add(order.userId);
    orders.push({ userId: order.userId, amount: order.amount / 100, paidAt: order.paidAt, renewal });
  }
  const orderCounts = (order: PaidOrder) => (order.userId ? allowed.has(order.userId) : !narrowed);
  const rangeOrders = orders.filter((order) => inRange(order.paidAt) && orderCounts(order));
  const payers = new Set(orders.filter((order) => order.userId).map((order) => order.userId!));
  const lastPrice = new Map<string, number>();
  for (const order of orders) if (order.userId) lastPrice.set(order.userId, order.amount);

  // ------------------------------------------------------------ events in the range
  const events = await eventsCollection();
  const eventQuery: Record<string, unknown> = { at: { $gte: filters.from, $lt: filters.to } };
  if (filters.device) eventQuery.platform = filters.device;
  if (filters.campaign) eventQuery["utm.campaign"] = filters.campaign === NO_CAMPAIGN ? { $exists: false } : filters.campaign;
  const eventAllowed = (event: EventDocument) => {
    if (event.userId) {
      const id = event.userId.toString();
      if (adminIds.has(id)) return false;
      // Events after sign up follow the account's cohort; a visit before
      // sign up (no account yet) is a new person.
      return filters.cohort === "all" ? true : allowed.has(id) || (filters.cohort === "new" && !byId.has(id));
    }
    return filters.cohort !== "existing";
  };

  const landing = new Set<string>();
  const landingPaid = new Set<string>();
  const sourceVisitors = new Map<string, Set<string>>();
  const sourcePaid = new Map<string, Set<string>>();
  const campaignVisitors = new Map<string, Set<string>>();
  const adVisitors = new Map<string, Set<string>>();
  const active = new Set<string>();
  const activeByDay = new Map<string, Set<string>>();
  const daysByUser = new Map<string, Set<string>>();
  const platformVisitors = new Map<string, Set<string>>();
  const browserVisitors = new Map<string, Set<string>>();
  const installShown = new Set<string>();
  const installClicked = new Set<string>();
  const installCompleted = new Set<string>();
  const standaloneVisitors = new Set<string>();
  const notificationAsked = new Set<string>();
  const notificationGranted = new Set<string>();
  let standaloneOpens = 0;
  let browserOpens = 0;
  let pausesCompleted = 0;
  let notificationsSent = 0;
  let notificationsFailed = 0;
  let notificationsOpened = 0;

  const eventCursor = events.find(eventQuery, {
    projection: { name: 1, at: 1, by: 1, userId: 1, anonId: 1, platform: 1, browser: 1, standalone: 1, utm: 1, paid: 1, props: 1 },
  });
  for await (const event of eventCursor) {
    if (!eventAllowed(event)) continue;
    const visitor = visitorOf(event);
    const userId = event.userId?.toString();
    if (userId) {
      active.add(userId);
      const day = indiaDate(event.at);
      add(activeByDay, day, userId);
      add(daysByUser, userId, day);
    }
    if (visitor && event.by !== "server") {
      add(platformVisitors, event.platform ?? "other", visitor);
      add(browserVisitors, event.browser || "other", visitor);
    }
    switch (event.name) {
      case "landing_view":
        if (!visitor) break;
        landing.add(visitor);
        if (event.paid) landingPaid.add(visitor);
        add(sourceVisitors, event.utm?.source || "direct / none", visitor);
        if (event.paid) add(sourcePaid, event.utm?.source || "direct / none", visitor);
        add(campaignVisitors, event.utm?.campaign || NO_CAMPAIGN, visitor);
        add(adVisitors, event.utm?.content || NO_CAMPAIGN, visitor);
        break;
      case "app_open":
        if (event.standalone) {
          standaloneOpens += 1;
          if (visitor) standaloneVisitors.add(visitor);
        } else browserOpens += 1;
        break;
      case "pause_completed":
        pausesCompleted += 1;
        break;
      case "install_prompt_shown":
        if (visitor) installShown.add(visitor);
        break;
      case "install_clicked":
        if (visitor) installClicked.add(visitor);
        break;
      case "install_completed":
        if (visitor) installCompleted.add(visitor);
        break;
      case "notification_permission":
        if (userId) {
          notificationAsked.add(userId);
          if (event.props?.state === "granted") notificationGranted.add(userId);
        }
        break;
      case "notification_sent":
        notificationsSent += 1;
        break;
      case "notification_failed":
        notificationsFailed += 1;
        break;
      case "notification_opened":
        notificationsOpened += 1;
        break;
    }
  }

  // ------------------------------------------------------------ ad spend
  const spendData = insights === undefined ? await loadInsights(filters) : insights;
  const foreign = spendData && "rows" in spendData ? spendData.rows.find((row) => row.currency !== "INR")?.currency : undefined;
  const spendRows = spendData && "rows" in spendData && !foreign ? spendData.rows.filter((row) => !filters.campaign || row.campaign === filters.campaign) : null;
  const spendNote = !spendData
    ? "Ad spend needs the ad account and a token with ads_read (Admin → Advertising)."
    : "error" in spendData
      ? `Meta didn't give ad spend: ${spendData.error}`
      : foreign
        ? `The ad account bills in ${foreign}, not rupees, so spend isn't compared with revenue here.`
      : filters.device
        ? "Meta's spend is for all devices; the device filter doesn't narrow it."
        : "From Meta's Marketing API.";
  const spend = spendRows ? money(spendRows.reduce((sum, row) => sum + row.spend, 0)) : null;
  const adClicks = spendRows ? spendRows.reduce((sum, row) => sum + row.clicks, 0) : null;

  // ------------------------------------------------------------ A. overview
  const now_ = now.getTime();
  const hasPass = (user: UserRow) => user.passLifetime === true || (user.passExpiresAt?.getTime() ?? 0) > now_;
  const paidSubscribers = users.filter((user) => hasPass(user) && payers.has(user.id));
  const mrr = money(paidSubscribers.reduce((sum, user) => sum + (lastPrice.get(user.id) ?? 0) / 12, 0));
  const revenue = money(rangeOrders.reduce((sum, order) => sum + order.amount, 0));
  const freeCompletedInRange = users.filter((user) => inRange(user.freePauseCompletedAt));
  const freeCompletedThenPaid = freeCompletedInRange.filter((user) => payers.has(user.id));

  const overview = [
    metric("total_users", "Registered users (all time)", users.length, "count"),
    metric("new_registrations", "New registrations", users.filter((user) => inRange(user.createdAt)).length, "count"),
    metric("active_users", "Active users", active.size, "count", "Signed in and used the app in the range."),
    metric("free_pauses_completed", "Free Pauses completed", freeCompletedInRange.length, "count"),
    metric("paid_subscribers", "Paid subscribers (now)", paidSubscribers.length, "count", "A Pass that is running today and was paid for (Passes given by hand are left out)."),
    metric("revenue", "Revenue", revenue, "inr"),
    metric("mrr", "Monthly recurring revenue", mrr, "inr", "Running paid Passes × their yearly price ÷ 12. Passes don't renew by themselves."),
    metric("free_to_paid", "Free-to-paid conversion", percent(freeCompletedThenPaid.length, freeCompletedInRange.length), "percent", "Of people who completed the free Pause in the range, how many have bought a Pass."),
  ];

  // ------------------------------------------------------------ B. acquisition
  const attributed = registrants.filter((user) => user.paidSource);
  const attributedCompleted = attributed.filter((user) => user.freePauseCompletedAt);
  const attributedPaid = attributed.filter((user) => payers.has(user.id));
  const attributedRevenue = money(
    rangeOrders.filter((order) => order.userId && byId.get(order.userId)?.paidSource).reduce((sum, order) => sum + order.amount, 0),
  );
  const totalPaidInRange = new Set(rangeOrders.filter((order) => !order.renewal && order.userId).map((order) => order.userId!));

  const groupRows = (keyOf: (user: UserRow) => string, visitors: Map<string, Set<string>>, spendKey: (row: AdInsightRow) => string): CampaignRow[] => {
    const keys = new Set<string>([...visitors.keys(), ...registrants.map(keyOf), ...(spendRows ?? []).map(spendKey)]);
    return [...keys]
      .map((key) => {
        const people = registrants.filter((user) => keyOf(user) === key);
        const ids = new Set(people.map((user) => user.id));
        const rowSpend = spendRows ? money(spendRows.filter((row) => spendKey(row) === key).reduce((sum, row) => sum + row.spend, 0)) : null;
        const rowClicks = spendRows ? spendRows.filter((row) => spendKey(row) === key).reduce((sum, row) => sum + row.clicks, 0) : null;
        const rowRevenue = money(rangeOrders.filter((order) => order.userId && ids.has(order.userId)).reduce((sum, order) => sum + order.amount, 0));
        return {
          key,
          visitors: visitors.get(key)?.size ?? 0,
          registrations: people.length,
          freePausesCompleted: people.filter((user) => user.freePauseCompletedAt).length,
          paidUsers: people.filter((user) => payers.has(user.id)).length,
          revenue: rowRevenue,
          spend: rowSpend,
          clicks: rowClicks,
          costPerRegistration: divide(rowSpend, people.length),
          roas: divide(rowRevenue, rowSpend),
        };
      })
      .sort((a, b) => b.visitors + b.registrations - (a.visitors + a.registrations));
  };

  const acquisition = {
    metrics: [
      metric("landing_visitors", "Landing page visitors", landing.size, "count", "Different browsers that opened a public page."),
      metric("paid_visitors", "From ads (paid)", landingPaid.size, "count", "Arrived with Meta's click id or a paid utm_medium."),
      metric("organic_visitors", "Organic", landing.size - landingPaid.size, "count"),
      metric("registrations_total", "Registrations (total)", registrants.length, "count"),
      metric("registrations_attributed", "Registrations from ads (attributed)", attributed.length, "count", "Signed up after arriving from an ad."),
      metric("purchases_total", "New paying customers (total)", [...totalPaidInRange].filter((id) => allowed.has(id) || !narrowed).length, "count"),
      metric("purchases_attributed", "New paying customers from ads", attributedPaid.length, "count", "Of the attributed registrations in the range, how many have paid."),
      metric("ad_spend", "Ad spend", spend, "inr", spendNote),
      metric("cost_per_visitor", "Cost per landing page visitor", divide(spend, landingPaid.size), "inr", "Spend ÷ visitors from ads."),
      metric("cost_per_registration", "Cost per registration", divide(spend, attributed.length), "inr", "Spend ÷ registrations from ads."),
      metric("cost_per_free_pause", "Cost per completed free Pause", divide(spend, attributedCompleted.length), "inr", "Spend ÷ free Pauses completed by people from ads."),
      metric("cac", "Customer acquisition cost", divide(spend, attributedPaid.length), "inr", "Spend ÷ paying customers from ads."),
      metric("roas", "Return on ad spend", divide(attributedRevenue, spend), "ratio", "Revenue from people who came from ads ÷ spend."),
    ],
    sources: [...sourceVisitors.entries()]
      .map(([source, set]) => ({ source, visitors: set.size, paidVisitors: sourcePaid.get(source)?.size ?? 0 }))
      .sort((a, b) => b.visitors - a.visitors),
    campaigns: groupRows(campaignOf, campaignVisitors, (row) => row.campaign || NO_CAMPAIGN),
    ads: groupRows((user) => user.source?.utm_content || NO_CAMPAIGN, adVisitors, (row) => row.ad || NO_CAMPAIGN),
    spendStatus: { available: spend !== null, note: spendNote },
  };

  // ------------------------------------------------------------ C. funnel
  const cohortIds = registrants.map((user) => user.id);
  const progress = cohortIds.length
    ? await events
        .aggregate<{ _id: string; ids: ObjectId[] }>([
          { $match: { userId: { $in: registrants.map((user) => new ObjectId(user.id)) }, name: { $in: ["pass_viewed", "checkout_opened"] } } },
          { $group: { _id: "$name", ids: { $addToSet: "$userId" } } },
        ])
        .toArray()
    : [];
  const reached = (name: string) => new Set((progress.find((row) => row._id === name)?.ids ?? []).map((id) => id.toString()));
  const viewedPass = reached("pass_viewed");
  const openedCheckout = reached("checkout_opened");
  const startedFree = registrants.filter((user) => user.freePauseStartedAt || user.trialStartedAt).length;
  const completedFree = registrants.filter((user) => user.freePauseCompletedAt).length;
  const paidCohort = registrants.filter((user) => payers.has(user.id)).length;
  const counts: Array<[string, string, number | null, string?]> = [
    ["ad_click", "Ad click", adClicks, adClicks === null ? spendNote : "Clicks reported by Meta."],
    ["landing", "Landing page", landing.size],
    ["registration", "Registration", registrants.length],
    ["free_started", "First free Pause started", startedFree],
    ["free_completed", "First free Pause completed", completedFree],
    ["pass_page", "Subscription page", registrants.filter((user) => viewedPass.has(user.id)).length],
    ["payment", "Payment started", registrants.filter((user) => openedCheckout.has(user.id)).length],
    ["paid", "Paid subscriber", paidCohort],
  ];
  const stages: FunnelStage[] = counts.map(([id, label, count, note], index) => {
    const before = index > 0 ? counts[index - 1][2] : null;
    // More than the stage before: people also arrive another way (signing
    // up without the landing page, say), so a percentage would mislead.
    if (count !== null && before !== null && count > before) {
      return { id, label, count, conversion: null, dropOff: null, note: note ?? "More than the stage before: some people reach this step another way (for example signing up without the landing page)." };
    }
    const conversion = count !== null && before !== null ? percent(count, before) : null;
    return { id, label, count, conversion, dropOff: conversion === null ? null : Math.round((100 - conversion) * 10) / 10, ...(note ? { note } : {}) };
  });
  const funnel = {
    stages,
    conversions: [
      metric("visitor_to_paid", "Visitor to paid", percent(paidCohort, landing.size), "percent"),
      metric("registration_to_paid", "Registration to paid", percent(paidCohort, registrants.length), "percent"),
      metric("free_pause_to_paid", "Free Pause to paid", percent(paidCohort, completedFree), "percent"),
    ],
    install: [
      metric("install_clicks", "Install button taps", installClicked.size, "count"),
      metric("install_confirmed", "Installs confirmed by the browser", installCompleted.size, "count", "Only Chrome and Edge report an install; iPhone never does."),
    ],
    note: "From registration on, the funnel follows the people who signed up in the range, to today. Ad clicks and visits are counted in the range. Installing is optional and tracked separately.",
  };

  // ------------------------------------------------------------ D. PWA
  const platformLabel: Record<string, string> = { ios: "iPhone / iPad", android: "Android", desktop: "Desktop", other: "Other" };
  const everyone = new Set<string>([...platformVisitors.values()].flatMap((set) => [...set]));
  const inferred = [...standaloneVisitors].filter((visitor) => !installCompleted.has(visitor)).length;
  const pwa = {
    metrics: [
      metric("install_prompt_shown", "Install guide shown", installShown.size, "count"),
      metric("install_clicks", "Install button taps", installClicked.size, "count"),
      metric("install_confirmed", "Confirmed installs", installCompleted.size, "count", "The browser said it installed (Chrome and Edge only)."),
      metric("install_inferred", "Inferred installs", inferred, "count", "Opened as the installed app, without a confirmation (mostly iPhone)."),
      metric("install_unknown", "Install status unknown", Math.max(0, everyone.size - installCompleted.size - inferred), "count", "Everyone else: may or may not have it installed."),
      metric("standalone_opens", "Opens as the installed app", standaloneOpens, "count"),
      metric("browser_opens", "Opens in a browser", browserOpens, "count"),
      metric("standalone_share", "Share of opens as the app", percent(standaloneOpens, standaloneOpens + browserOpens), "percent"),
    ],
    platforms: [...platformVisitors.entries()].map(([key, set]) => ({ key: platformLabel[key] ?? key, visitors: set.size })).sort((a, b) => b.visitors - a.visitors),
    browsers: [...browserVisitors.entries()].map(([key, set]) => ({ key, visitors: set.size })).sort((a, b) => b.visitors - a.visitors),
  };

  // ------------------------------------------------------------ E. engagement
  const anchor = end;
  const distinctActive = async (days: number) => {
    const query: Record<string, unknown> = { ...eventQuery, at: { $gte: new Date(anchor.getTime() - days * DAY), $lt: anchor }, userId: { $exists: true } };
    const ids = (await events.distinct("userId", query)) as ObjectId[];
    return ids.map((id) => id.toString()).filter((id) => !adminIds.has(id) && (filters.cohort === "all" || allowed.has(id))).length;
  };
  const rangeDays = Math.max(1, Math.round((Math.min(filters.to.getTime(), now_) - filters.from.getTime()) / DAY));
  const dauAverage = activeByDay.size ? Math.round(([...activeByDay.values()].reduce((sum, set) => sum + set.size, 0) / rangeDays) * 10) / 10 : 0;
  const returning = [...daysByUser.values()].filter((days) => days.size >= 2).length;

  const retention = await retentionOf(registrants, now);
  const renewal = renewalOf(orders.filter(orderCounts), now, filters);
  const churn = churnOf(users, payers, filters, now);

  const engagement = [
    metric("dau", "Daily active users (average)", dauAverage, "count", "Average over the days in the range."),
    metric("wau", "Weekly active users", await distinctActive(7), "count", `The 7 days up to ${indiaDate(new Date(anchor.getTime() - 1))}.`),
    metric("mau", "Monthly active users", await distinctActive(30), "count", `The 30 days up to ${indiaDate(new Date(anchor.getTime() - 1))}.`),
    metric("pauses_per_user", "Pauses per active user", active.size ? Math.round((pausesCompleted / active.size) * 10) / 10 : null, "count", "Completed Pauses ÷ active users."),
    metric("returning_users", "Returning users", returning, "count", "Used the app on two or more days in the range."),
    ...retention,
    renewal,
    churn,
  ];

  // ------------------------------------------------------------ F. revenue
  const series = (keyOf: (date: Date) => string): SeriesPoint[] => {
    const map = new Map<string, SeriesPoint>();
    for (const order of rangeOrders) {
      const key = keyOf(order.paidAt);
      const point = map.get(key) ?? { period: key, revenue: 0, newRevenue: 0, renewalRevenue: 0, orders: 0 };
      point.revenue = money(point.revenue + order.amount);
      if (order.renewal) point.renewalRevenue = money(point.renewalRevenue + order.amount);
      else point.newRevenue = money(point.newRevenue + order.amount);
      point.orders += 1;
      map.set(key, point);
    }
    return [...map.values()].sort((a, b) => a.period.localeCompare(b.period));
  };
  const weekOf = (date: Date) => {
    const day = new Date(Date.parse(indiaDate(date)));
    const monday = new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * DAY);
    return `week of ${monday.toISOString().slice(0, 10)}`;
  };
  const payersInRange = new Set(rangeOrders.map((order) => order.userId ?? `deleted-${order.paidAt.getTime()}`));
  const arppu = payersInRange.size ? money(revenue / payersInRange.size) : null;
  const renewalRate = renewal.value;
  const ltv = arppu !== null && renewalRate !== null ? money(arppu * (1 + renewalRate / 100 + (renewalRate / 100) ** 2)) : null;
  const cac = acquisition.metrics.find((item) => item.id === "cac")?.value ?? null;
  const revenueSection = {
    metrics: [
      metric("revenue_total", "Revenue", revenue, "inr"),
      metric("revenue_new", "New Pass revenue", money(rangeOrders.filter((order) => !order.renewal).reduce((sum, order) => sum + order.amount, 0)), "inr"),
      metric("revenue_renewal", "Renewal revenue", money(rangeOrders.filter((order) => order.renewal).reduce((sum, order) => sum + order.amount, 0)), "inr"),
      metric("revenue_yearly_pass", "Yearly Pass revenue", revenue, "inr", "The yearly Pass is the only plan on sale."),
      metric("refunds", "Refunds", null, "inr", "Not recorded in Inner Pause: refunds are made in the Razorpay dashboard."),
      metric("mrr", "Monthly recurring revenue", mrr, "inr"),
      metric("arppu", "Average revenue per paying user", arppu, "inr"),
      metric("ltv", "Customer lifetime value", ltv, "inr", ltv === null ? "Needs at least one Pass to have come up for renewal." : "Average payment × (1 + renewal rate + renewal rate²): three years."),
      metric("cac_vs_ltv", "Lifetime value ÷ acquisition cost", divide(ltv, cac), "ratio", "Needs both ad spend and renewal data."),
    ],
    daily: series(indiaDate),
    weekly: series(weekOf),
    monthly: series((date) => indiaDate(date).slice(0, 7)),
  };

  // ------------------------------------------------------------ G. notifications
  const pushSubscriptions = await db
    .collection<{ userId: string; active: boolean }>("push_subscriptions")
    .find({ active: true }, { projection: { userId: 1 } })
    .toArray();
  const activeSubscriptions = pushSubscriptions.filter((item) => !adminIds.has(item.userId) && (!narrowed || allowed.has(item.userId))).length;
  const notifications = [
    metric("eligible_users", "Eligible users", active.size, "count", "Signed-in people who used the app in the range."),
    metric("opt_in_rate", "Opt-in rate", percent(notificationGranted.size, active.size), "percent", "Allowed notifications when asked, of eligible users."),
    metric("opted_in", "Allowed notifications", notificationGranted.size, "count"),
    metric("asked", "Asked for permission", notificationAsked.size, "count"),
    metric("active_subscriptions", "Active push subscriptions (now)", activeSubscriptions, "count"),
    metric("sent", "Notifications sent", notificationsSent, "count", "Accepted by the browser's push service."),
    metric("delivered", "Delivered", null, "count", "Web push doesn't report delivery to the phone."),
    metric("clicks", "Notification taps", notificationsOpened, "count"),
    metric("click_rate", "Tap rate", percent(notificationsOpened, notificationsSent), "percent"),
    metric("failures", "Failures", notificationsFailed, "count", "Including devices that switched notifications off."),
  ];

  const campaignNames = new Set<string>([...allUsers.map(campaignOf), ...(spendRows ?? []).map((row) => row.campaign || NO_CAMPAIGN)]);
  return {
    generatedAt: now.toISOString(),
    filters: { from: filters.fromDate, to: filters.toDate, campaign: filters.campaign ?? null, device: filters.device ?? null, cohort: filters.cohort },
    campaigns: [...campaignNames].sort(),
    overview,
    acquisition,
    funnel,
    pwa,
    engagement,
    revenue: revenueSection,
    notifications,
  };
}

/**
 * Day 1, 7 and 30 retention of the people who signed up in the range: came
 * back on that day after signing up, or later. Only people whose day has
 * arrived count; none yet means unavailable.
 */
async function retentionOf(cohort: UserRow[], now: Date): Promise<Metric[]> {
  const events = await eventsCollection();
  const ids = cohort.map((user) => new ObjectId(user.id));
  const offsets = new Map<string, number>();
  if (ids.length) {
    const created = new Map(cohort.map((user) => [user.id, user.createdAt.getTime()]));
    const cursor = events.find({ userId: { $in: ids }, by: "app" }, { projection: { userId: 1, at: 1 } });
    for await (const event of cursor) {
      const id = event.userId!.toString();
      const day = Math.floor((event.at.getTime() - (created.get(id) ?? 0)) / DAY);
      offsets.set(id, Math.max(offsets.get(id) ?? -1, day));
    }
  }
  return [1, 7, 30].map((day) => {
    const eligible = cohort.filter((user) => user.createdAt.getTime() + day * DAY <= now.getTime());
    const kept = eligible.filter((user) => (offsets.get(user.id) ?? -1) >= day).length;
    return metric(
      `retention_d${day}`,
      `Day ${day} retention`,
      eligible.length ? percent(kept, eligible.length) : null,
      "percent",
      eligible.length ? `Of ${eligible.length} people who signed up in the range at least ${day} day${day === 1 ? "" : "s"} ago, used the app on day ${day} or later.` : `Nobody who signed up in the range has reached day ${day} yet.`,
    );
  });
}

/** Of first-year Passes that came up for renewal in the range, how many were renewed. */
function renewalOf(orders: PaidOrder[], now: Date, filters: ReportFilters): Metric {
  const firstByUser = new Map<string, Date>();
  const renewedUsers = new Set<string>();
  for (const order of orders) {
    if (!order.userId) continue;
    if (!firstByUser.has(order.userId)) firstByUser.set(order.userId, order.paidAt);
    else if (order.renewal) renewedUsers.add(order.userId);
  }
  const due = [...firstByUser.entries()].filter(([, first]) => {
    const dueAt = first.getTime() + 365 * DAY;
    return dueAt >= filters.from.getTime() && dueAt < Math.min(filters.to.getTime(), now.getTime());
  });
  return metric(
    "renewal_rate",
    "Subscription renewal rate",
    due.length ? percent(due.filter(([id]) => renewedUsers.has(id)).length, due.length) : null,
    "percent",
    due.length ? `Of ${due.length} Passes that came up for renewal in the range.` : "No paid Pass came up for renewal in the range (the yearly Pass runs a year).",
  );
}

/** Paid Passes that ended in the range without a new one, of those running when it began. */
function churnOf(users: UserRow[], payers: Set<string>, filters: ReportFilters, now: Date): Metric {
  const stop = Math.min(filters.to.getTime(), now.getTime());
  const paid = users.filter((user) => payers.has(user.id) && !user.passLifetime && user.passExpiresAt);
  const runningAtStart = paid.filter((user) => (user.passActivatedAt?.getTime() ?? 0) <= filters.from.getTime() && user.passExpiresAt!.getTime() > filters.from.getTime());
  const ended = paid.filter((user) => user.passExpiresAt!.getTime() >= filters.from.getTime() && user.passExpiresAt!.getTime() < stop);
  return metric(
    "churn",
    "Subscription churn",
    runningAtStart.length ? percent(ended.length, runningAtStart.length) : null,
    "percent",
    runningAtStart.length ? `${ended.length} of ${runningAtStart.length} paid Passes running at the start ended without renewing.` : "No paid Pass was running at the start of the range.",
  );
}

// ---------------------------------------------------------------- CSV

const csvCell = (value: unknown) => {
  const text = value === null || value === undefined ? "Unavailable" : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** The whole report as one spreadsheet: a metrics block, then each table. */
export function analyticsCsv(report: AnalyticsReport) {
  const lines: string[] = [];
  const row = (...cells: unknown[]) => lines.push(cells.map(csvCell).join(","));
  row("Inner Pause analytics", `${report.filters.from} to ${report.filters.to}`, `campaign: ${report.filters.campaign ?? "all"}`, `device: ${report.filters.device ?? "all"}`, `users: ${report.filters.cohort}`);
  row();
  row("Section", "Metric", "Value", "Unit", "Note");
  const metrics = (section: string, list: Metric[]) => list.forEach((item) => row(section, item.label, item.value, item.format, item.note ?? ""));
  metrics("A. Overview", report.overview);
  metrics("B. Acquisition", report.acquisition.metrics);
  metrics("C. Funnel", report.funnel.conversions);
  metrics("C. Funnel (install)", report.funnel.install);
  metrics("D. PWA", report.pwa.metrics);
  metrics("E. Engagement", report.engagement);
  metrics("F. Revenue", report.revenue.metrics);
  metrics("G. Notifications", report.notifications);
  row();
  row("Funnel stage", "People", "Conversion from previous %", "Drop-off %", "Note");
  report.funnel.stages.forEach((stage) => row(stage.label, stage.count, stage.conversion, stage.dropOff, stage.note ?? ""));
  const table = (title: string, rows: CampaignRow[]) => {
    row();
    row(title, "Visitors", "Registrations", "Free Pauses completed", "Paid users", "Revenue (INR)", "Spend (INR)", "Clicks", "Cost per registration", "ROAS");
    rows.forEach((item) => row(item.key, item.visitors, item.registrations, item.freePausesCompleted, item.paidUsers, item.revenue, item.spend, item.clicks, item.costPerRegistration, item.roas));
  };
  table("Campaign", report.acquisition.campaigns);
  table("Ad (utm_content)", report.acquisition.ads);
  row();
  row("Traffic source", "Visitors", "From ads");
  report.acquisition.sources.forEach((item) => row(item.source, item.visitors, item.paidVisitors));
  row();
  row("Device", "Visitors");
  report.pwa.platforms.forEach((item) => row(item.key, item.visitors));
  row();
  row("Browser", "Visitors");
  report.pwa.browsers.forEach((item) => row(item.key, item.visitors));
  row();
  row("Day", "Revenue (INR)", "New", "Renewal", "Payments");
  report.revenue.daily.forEach((item) => row(item.period, item.revenue, item.newRevenue, item.renewalRevenue, item.orders));
  return `${lines.join("\n")}\n`;
}
