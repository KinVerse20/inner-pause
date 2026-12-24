"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import type { PassState } from "@inner-pause/shared";

import { apiFetch, apiUrl } from "@/lib/api";
import { formatPassDate } from "@/lib/pass-summary";
import { AdminPricing } from "@/components/admin-pricing";
import { AdminAdvertising } from "@/components/admin-advertising";
import { AdminAnalytics } from "@/components/admin-analytics";
import { AdminUserAccount } from "@/components/admin-user-account";
import { AdminInvites } from "@/components/admin-invites";
import { AdminRefunds } from "@/components/admin-refunds";
import { IconBug, IconChart, IconChevronRight, IconMail, IconPerson, IconSliders, IconTicket } from "@/components/pause-icons";

// /admin (docs/COMMERCIAL_PLAN.md C7): the founder's tools. A first page
// with a few numbers and one card per tool (Users, Bug reports, Pricing,
// Numbers, Meta ads); each opens on its own page (?section=…), so the
// browser's Back works. Linked from Settings for admin accounts. Only
// accounts in ADMIN_EMAILS; to anyone else the API answers "not found" and
// so does this page.

type BugStatus = "new" | "valid" | "not-a-bug" | "duplicate";

interface BugReport {
  id: string;
  userId: string | null;
  userEmail: string;
  userName: string;
  description: string;
  page: string;
  userAgent: string;
  hasScreenshot: boolean;
  status: BugStatus;
  createdAt: string;
  rewardedAt: string | null;
  rewardedUntil: string | null;
  /** What the user sees with the report: the reason, or a thank you. */
  adminNote: string | null;
  reviewedAt: string | null;
}

interface AdminUser {
  id: string;
  email: string;
  fullName: string;
  createdAt: string;
  phone: string;
  whatsappOptIn: boolean;
  pass: PassState;
}

const FILTERS: Array<{ id: BugStatus | "all"; label: string }> = [
  { id: "new", label: "New" },
  { id: "valid", label: "Valid" },
  { id: "not-a-bug", label: "Not a bug" },
  { id: "duplicate", label: "Duplicate" },
  { id: "all", label: "All" },
];

const STATUS_LABEL: Record<BugStatus, string> = { new: "New", valid: "Valid", "not-a-bug": "Not a bug", duplicate: "Duplicate" };

// What the reporter is shown for each decision, to help write the note.
const NOTE_PROMPT: Partial<Record<BugStatus, string>> = {
  valid: "A thank you for them (optional)",
  "not-a-bug": "Why it isn't a bug (they'll see this)",
  duplicate: "Which report it repeats, or a kind word (they'll see this)",
};

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** A user's Pass as a small coloured label: green while it runs. */
function PassChip({ pass }: { pass: PassState }) {
  const on = pass.status === "active";
  return (
    <span
      className="mt-1 inline-flex rounded-full px-2 py-0.5 text-[0.72rem] font-semibold"
      style={on ? { background: "color-mix(in srgb, var(--ds-success) 16%, var(--ds-surface))", color: "color-mix(in srgb, var(--ds-success) 75%, var(--ds-text))" } : { background: "var(--ds-surface-raised)", color: "var(--ds-text-secondary)", boxShadow: "inset 0 0 0 1px var(--ds-border)" }}
    >
      {passLine(pass)}
    </span>
  );
}

function passLine(pass: PassState) {
  if (pass.lifetime) return "Pass for life";
  if (pass.expiresAt) return `${pass.status === "active" ? "Pass until" : "Pass ended"} ${formatPassDate(new Date(pass.expiresAt))}`;
  return `No Pass · ${trialLine(pass.trial)}`;
}

function trialLine(trial: PassState["trial"]) {
  if (trial.kind === "pause") {
    if (trial.blocked) return "free trial refused";
    const used = (["sleep", "calm"] as const).filter((kind) => trial.free?.[kind]?.countedAt);
    return used.length === 2 || trial.completedAt ? "free Pauses used" : used.length ? `free ${used[0]} used` : "free Pauses not used";
  }
  if (!trial.startedAt || !trial.endsAt) return "trial not started";
  return Date.parse(trial.endsAt) > Date.now() ? `on trial until ${formatPassDate(new Date(trial.endsAt))}` : `trial ended ${formatPassDate(new Date(trial.endsAt))}`;
}

type Section = "users" | "bugs" | "refunds" | "invites" | "pricing" | "numbers" | "ads";

interface SectionInfo {
  id: Section;
  title: string;
  description: string;
  Icon: (props: React.SVGProps<SVGSVGElement>) => React.ReactNode;
  tone: string;
  wide?: boolean;
}

// The founder's tools, in the order they're used: people first, then
// money, then setup. Each opens on its own page with a way back.
const GROUPS: Array<{ title: string; sections: SectionInfo[] }> = [
  {
    title: "Day to day",
    sections: [
      { id: "users", title: "Users", description: "Find someone, give Pass time, fix an account", Icon: IconPerson, tone: "var(--ds-accent)" },
      { id: "bugs", title: "Bug reports", description: "A valid report gives a month of Pass", Icon: IconBug, tone: "var(--ds-outcome-release)" },
      { id: "refunds", title: "Refunds", description: "Requests within 14 days: refund or decline", Icon: IconTicket, tone: "var(--ds-outcome-reset)" },
      { id: "invites", title: "Invites", description: "Links that give a few days free, and who used them", Icon: IconMail, tone: "var(--ds-outcome-calm)" },
    ],
  },
  {
    title: "Business",
    sections: [
      { id: "pricing", title: "Pricing", description: "The Pass price, and the MRP shown struck out", Icon: IconTicket, tone: "#E0A868" },
      { id: "numbers", title: "Numbers", description: "Visitors, sign ups, free Pauses, payments", Icon: IconChart, tone: "var(--ds-outcome-calm)", wide: true },
    ],
  },
  {
    title: "Setup",
    sections: [{ id: "ads", title: "Meta ads", description: "Pixel, Conversions API and ad spend", Icon: IconSliders, tone: "var(--ds-outcome-confidence)" }],
  },
];
const SECTIONS = GROUPS.flatMap((group) => group.sections);

interface Glance {
  newBugs: number | null;
  waitingRefunds: number | null;
  price: { priceInr: number; listPriceInr: number } | null;
  users: number | null;
  newUsers: number | null;
  paid: number | null;
  adsOn: boolean | null;
}

const rupees = (value: number) => `₹${value.toLocaleString("en-IN")}`;

async function getJson<T>(path: string): Promise<T | null> {
  try {
    const response = await apiFetch(path, { cache: "no-store" });
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
}

export function AdminScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const opened = SECTIONS.find((item) => item.id === params.get("section")) ?? null;

  useEffect(() => {
    apiFetch("/api/admin/me", { cache: "no-store" })
      .then((response) => setAllowed(response.ok))
      .catch(() => setAllowed(false));
  }, []);

  const open = (section: Section | null) => {
    router.push(section ? `/admin?section=${section}` : "/admin", { scroll: true });
  };

  return (
    <div className="min-h-dvh" style={{ background: "var(--ds-bg)", color: "var(--ds-text)", fontFamily: "var(--ds-font-sans)" }}>
      <main className={`mx-auto w-full ${opened?.wide ? "max-w-[76rem]" : "max-w-[44rem]"} space-y-5 px-4 pb-12 pt-[calc(1.25rem+env(safe-area-inset-top))]`}>
        {allowed === null ? (
          <p className="pt-10 text-center text-[0.9rem]" style={{ color: "var(--ds-text-muted)" }}>
            Loading
          </p>
        ) : !allowed ? (
          <div className="grid justify-items-center gap-3 pt-24 text-center">
            <h1 className="ds-h2">Page not found</h1>
            <Link href="/" className="ds-tap min-h-11 rounded-full px-4 py-2.5 text-[0.9rem] font-semibold" style={{ color: "var(--ds-accent)" }}>
              Back to Home
            </Link>
          </div>
        ) : opened ? (
          <>
            <header className="space-y-3">
              <button
                type="button"
                onClick={() => open(null)}
                className="ds-tap -ml-1 inline-flex min-h-11 items-center gap-1 rounded-full pr-3 text-[0.88rem] font-semibold"
                style={{ color: "var(--ds-accent)" }}
              >
                <IconChevronRight className="h-4 w-4" style={{ transform: "scaleX(-1)" }} />
                Admin
              </button>
              <div className="flex items-center gap-3">
                <SectionIcon section={opened} />
                <div className="min-w-0">
                  <h1 className="ds-h2">{opened.title}</h1>
                  <p className="text-[0.88rem]" style={{ color: "var(--ds-text-secondary)" }}>
                    {opened.description}
                  </p>
                </div>
              </div>
            </header>
            {opened.id === "users" ? <Users /> : opened.id === "bugs" ? <BugReports /> : opened.id === "refunds" ? <AdminRefunds /> : opened.id === "invites" ? <AdminInvites /> : opened.id === "pricing" ? <AdminPricing /> : opened.id === "numbers" ? <AdminAnalytics /> : <AdminAdvertising />}
          </>
        ) : (
          <AdminHome onOpen={open} />
        )}
      </main>
    </div>
  );
}

function SectionIcon({ section, small = false }: { section: SectionInfo; small?: boolean }) {
  const { Icon, tone } = section;
  return (
    <span
      className={`grid shrink-0 place-items-center rounded-full ${small ? "h-11 w-11" : "h-12 w-12"}`}
      style={{ background: `color-mix(in srgb, ${tone} 16%, var(--ds-surface))`, color: `color-mix(in srgb, ${tone} 80%, var(--ds-text))` }}
      aria-hidden="true"
    >
      <Icon className="h-5 w-5" />
    </span>
  );
}

/** Admin's first page: a few numbers at a glance, then one card per tool. */
function AdminHome({ onOpen }: { onOpen: (section: Section) => void }) {
  const [glance, setGlance] = useState<Glance>({ newBugs: null, waitingRefunds: null, price: null, users: null, newUsers: null, paid: null, adsOn: null });

  useEffect(() => {
    let live = true;
    const today = new Date();
    const from = new Date(today.getTime() - 6 * 24 * 60 * 60 * 1000);
    const day = (date: Date) => date.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    void Promise.all([
      getJson<{ reports: unknown[] }>("/api/admin/bugs?status=new"),
      getJson<{ priceInr: number; listPriceInr: number }>("/api/admin/pricing"),
      getJson<{ overview: Array<{ id: string; value: number | null }> }>(`/api/admin/analytics?from=${day(from)}&to=${day(today)}`),
      getJson<{ settings: { enabled: boolean } }>("/api/admin/advertising"),
      getJson<{ requests: Array<{ status: string }> }>("/api/admin/refunds"),
    ]).then(([bugs, price, report, ads, refunds]) => {
      if (!live) return;
      const metric = (id: string) => report?.overview.find((item) => item.id === id)?.value ?? null;
      setGlance({
        newBugs: bugs ? bugs.reports.length : null,
        waitingRefunds: refunds ? refunds.requests.filter((request) => request.status === "pending").length : null,
        price,
        users: metric("total_users"),
        newUsers: metric("new_registrations"),
        paid: metric("paid_subscribers"),
        adsOn: ads ? ads.settings.enabled : null,
      });
    });
    return () => {
      live = false;
    };
  }, []);

  const status: Record<Section, string | null> = {
    users: glance.users === null ? null : `${glance.users.toLocaleString("en-IN")} accounts`,
    bugs: glance.newBugs === null ? null : glance.newBugs === 0 ? "All reviewed" : `${glance.newBugs} new`,
    refunds: glance.waitingRefunds === null ? null : glance.waitingRefunds === 0 ? "None waiting" : `${glance.waitingRefunds} waiting`,
    invites: null,
    pricing: glance.price ? `${rupees(glance.price.priceInr)}${glance.price.priceInr < glance.price.listPriceInr ? ` · MRP ${rupees(glance.price.listPriceInr)}` : ""}` : null,
    numbers: null,
    ads: glance.adsOn === null ? null : glance.adsOn ? "On" : "Off",
  };

  return (
    <>
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="ds-display text-[1.7rem]">Admin</h1>
          <p className="mt-1 text-[0.9rem]" style={{ color: "var(--ds-text-secondary)" }}>
            Everything that runs Inner Pause, in one place.
          </p>
        </div>
        <Link href="/profile" className="ds-tap inline-flex min-h-11 shrink-0 items-center rounded-full px-3 text-[0.85rem] font-semibold" style={{ color: "var(--ds-accent)" }}>
          Back to the app
        </Link>
      </header>

      <section aria-label="This week" className="grid grid-cols-3 gap-2.5">
        <GlanceTile label="New sign ups" sub="last 7 days" value={glance.newUsers} />
        <GlanceTile label="Paying now" sub="running Passes" value={glance.paid} />
        <GlanceTile label="Bug reports" sub="waiting" value={glance.newBugs} highlight={Boolean(glance.newBugs)} />
      </section>

      {GROUPS.map((group) => (
        <section key={group.title} aria-label={group.title} className="space-y-2">
          <h2 className="ds-label px-1 uppercase" style={{ color: "var(--ds-text-muted)" }}>
            {group.title}
          </h2>
          <div className="ds-card divide-y overflow-hidden" style={{ borderColor: "var(--ds-border)" }}>
            {group.sections.map((section) => (
              <button
                key={section.id}
                type="button"
                onClick={() => onOpen(section.id)}
                className="ds-tap flex w-full items-center gap-3.5 px-4 py-3.5 text-left"
              >
                <SectionIcon section={section} small />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-[0.98rem] font-semibold">{section.title}</span>
                    {status[section.id] ? (
                      <span
                        className="rounded-full px-2 py-0.5 text-[0.72rem] font-semibold"
                        style={
                          (section.id === "bugs" && glance.newBugs) || (section.id === "refunds" && glance.waitingRefunds)
                            ? { background: "var(--ds-accent)", color: "var(--ds-accent-on)" }
                            : { background: "var(--ds-surface-raised)", color: "var(--ds-text-secondary)", boxShadow: "inset 0 0 0 1px var(--ds-border)" }
                        }
                      >
                        {status[section.id]}
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-0.5 block text-[0.82rem] leading-5" style={{ color: "var(--ds-text-secondary)" }}>
                    {section.description}
                  </span>
                </span>
                <IconChevronRight className="h-4 w-4 shrink-0" style={{ color: "var(--ds-text-muted)" }} />
              </button>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

function GlanceTile({ label, sub, value, highlight = false }: { label: string; sub: string; value: number | null; highlight?: boolean }) {
  return (
    <div
      className="rounded-[var(--ds-radius-md)] px-3 py-3"
      style={{ background: highlight ? "var(--ds-accent-soft)" : "var(--ds-surface)", boxShadow: "var(--ds-elevation-1)" }}
    >
      <p className="ds-num text-[1.5rem] font-semibold leading-tight">{value === null ? "–" : value.toLocaleString("en-IN")}</p>
      <p className="mt-0.5 text-[0.8rem] font-medium leading-tight">{label}</p>
      <p className="text-[0.7rem]" style={{ color: "var(--ds-text-muted)" }}>
        {sub}
      </p>
    </div>
  );
}

function BugReports() {
  const [filter, setFilter] = useState<BugStatus | "all">("new");
  const [reports, setReports] = useState<BugReport[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // The decision being written: its report, status and the note for the user.
  const [deciding, setDeciding] = useState<{ id: string; status: BugStatus } | null>(null);
  const [note, setNote] = useState("");

  const load = useCallback(async (which: BugStatus | "all") => {
    setError(null);
    try {
      const response = await apiFetch(`/api/admin/bugs${which === "all" ? "" : `?status=${which}`}`, { cache: "no-store" });
      if (!response.ok) throw new Error();
      setReports(((await response.json()) as { reports: BugReport[] }).reports);
    } catch {
      setError("Couldn't load the reports. Try again.");
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(filter);
  }, [filter, load]);

  const choose = (report: BugReport, status: BugStatus) => {
    if (status === "new") {
      void setStatus(report, status, "");
      return;
    }
    setDeciding({ id: report.id, status });
    setNote(report.status === status ? (report.adminNote ?? "") : "");
  };

  const setStatus = async (report: BugReport, status: BugStatus, message: string) => {
    setBusyId(report.id);
    setNotice(null);
    try {
      const response = await apiFetch(`/api/admin/bugs/${report.id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, note: message.trim() }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        setNotice(payload.error ?? "That didn't save. Try again.");
        return;
      }
      setDeciding(null);
      setNote("");
      const { report: updated, rewarded } = (await response.json()) as { report: BugReport; rewarded: boolean };
      if (rewarded && updated.rewardedUntil) {
        setNotice(`A month added for ${updated.userName || updated.userEmail}. Their Pass now runs until ${formatPassDate(new Date(updated.rewardedUntil))}.`);
      }
      setReports((current) => (current ?? []).map((item) => (item.id === updated.id ? updated : item)).filter((item) => filter === "all" || item.status === filter));
    } catch {
      setNotice("That didn't save. Try again.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="space-y-4" aria-label="Bug reports">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={filter === item.id}
            onClick={() => setFilter(item.id)}
            className="ds-tap min-h-11 rounded-full border px-3.5 text-[0.85rem] font-medium"
            style={{ borderColor: filter === item.id ? "var(--ds-accent)" : "var(--ds-border)", color: filter === item.id ? "var(--ds-accent)" : "var(--ds-text-secondary)" }}
          >
            {item.label}
          </button>
        ))}
      </div>
      {notice ? (
        <p role="status" className="rounded-[var(--ds-radius-md)] px-4 py-3 text-[0.88rem]" style={{ background: "var(--ds-accent-soft)" }}>
          {notice}
        </p>
      ) : null}
      {error ? (
        <p role="alert" style={{ color: "var(--ds-error)" }}>
          {error}
        </p>
      ) : reports === null ? null : reports.length === 0 ? (
        <p className="py-6 text-center text-[0.9rem]" style={{ color: "var(--ds-text-muted)" }}>
          Nothing here.
        </p>
      ) : (
        <ul className="space-y-3">
          {reports.map((report) => (
            <li key={report.id} className="ds-card space-y-3 px-4 py-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-[0.95rem] font-semibold">
                  {report.userName || "Deleted account"} <span className="font-normal" style={{ color: "var(--ds-text-muted)" }}>{report.userEmail}</span>
                </p>
                <p className="text-[0.8rem]" style={{ color: "var(--ds-text-muted)" }}>
                  {when(report.createdAt)} · {STATUS_LABEL[report.status]}
                </p>
              </div>
              <p className="whitespace-pre-wrap text-[0.92rem] leading-6">{report.description}</p>
              {report.hasScreenshot ? (
                <a href={apiUrl(`/api/admin/bugs/${report.id}/screenshot`)} target="_blank" rel="noreferrer" className="block w-fit">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={apiUrl(`/api/admin/bugs/${report.id}/screenshot`)} alt="Screenshot sent with the report" className="max-h-72 rounded-[var(--ds-radius-sm)] border" style={{ borderColor: "var(--ds-border)" }} />
                </a>
              ) : null}
              <p className="text-[0.75rem] leading-5" style={{ color: "var(--ds-text-muted)" }}>
                {report.page} · {report.userAgent}
              </p>
              {report.rewardedAt ? (
                <p className="text-[0.85rem] font-medium" style={{ color: "var(--ds-success)" }}>
                  Month given{report.rewardedUntil ? ` · Pass until ${formatPassDate(new Date(report.rewardedUntil))}` : ""}
                </p>
              ) : null}
              {report.adminNote ? (
                <p className="rounded-[var(--ds-radius-sm)] px-3 py-2 text-[0.85rem] leading-6" style={{ background: "var(--ds-surface)" }}>
                  <span className="font-semibold">They see: </span>
                  {report.adminNote}
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {report.status !== "valid" && !report.rewardedAt && report.userId ? (
                  <button type="button" disabled={busyId === report.id} onClick={() => choose(report, "valid")} className="ds-filled ds-tap min-h-11 px-4 text-[0.85rem] disabled:opacity-55">
                    Valid · give 1 month
                  </button>
                ) : null}
                {(["not-a-bug", "duplicate", "new"] as const)
                  .filter((status) => status !== report.status)
                  .map((status) => (
                    <button
                      key={status}
                      type="button"
                      disabled={busyId === report.id}
                      onClick={() => choose(report, status)}
                      className="ds-tap min-h-11 rounded-full border px-4 text-[0.85rem] font-medium disabled:opacity-55"
                      style={{ borderColor: "var(--ds-border)" }}
                    >
                      {status === "new" ? "Back to New" : STATUS_LABEL[status]}
                    </button>
                  ))}
              </div>
              {deciding?.id === report.id ? (
                <div className="space-y-2 rounded-[var(--ds-radius-md)] px-3 py-3" style={{ background: "var(--ds-accent-soft)" }}>
                  <label htmlFor={`note-${report.id}`} className="block text-[0.85rem] font-semibold">
                    {STATUS_LABEL[deciding.status]}: {NOTE_PROMPT[deciding.status]}
                  </label>
                  <textarea
                    id={`note-${report.id}`}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    rows={3}
                    maxLength={500}
                    autoFocus
                    className="ds-field w-full resize-none text-[0.9rem] leading-6"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busyId === report.id || (deciding.status !== "valid" && !note.trim())}
                      onClick={() => void setStatus(report, deciding.status, note)}
                      className="ds-filled ds-tap min-h-11 px-4 text-[0.85rem] disabled:opacity-55"
                    >
                      {deciding.status === "valid" ? "Give 1 month" : "Send to them"}
                    </button>
                    <button type="button" onClick={() => setDeciding(null)} className="ds-tap min-h-11 rounded-full px-3 text-[0.85rem] font-medium" style={{ color: "var(--ds-text-secondary)" }}>
                      Cancel
                    </button>
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Users() {
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async (text: string) => {
    const response = await apiFetch(`/api/admin/users?q=${encodeURIComponent(text.trim())}`, { cache: "no-store" }).catch(() => null);
    setUsers(response?.ok ? ((await response.json()) as { users: AdminUser[] }).users : []);
  }, []);

  // The newest accounts, before any search.
  useEffect(() => {
    let live = true;
    apiFetch("/api/admin/users", { cache: "no-store" })
      .then(async (response) => (response.ok ? ((await response.json()) as { users: AdminUser[] }).users : []))
      .catch(() => [])
      .then((found) => {
        if (live) setUsers(found);
      });
    return () => {
      live = false;
    };
  }, []);

  const search = (event: React.FormEvent) => {
    event.preventDefault();
    setNotice(null);
    void load(query);
  };

  if (openId) {
    return (
      <AdminUserAccount
        userId={openId}
        onBack={() => {
          setOpenId(null);
          void load(query);
        }}
      />
    );
  }

  return (
    <section className="space-y-4" aria-label="Users">
      <form onSubmit={search} className="flex gap-2">
        <label htmlFor="admin-user-search" className="sr-only">
          Email or name
        </label>
        <input id="admin-user-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Email, name or phone" className="ds-field min-w-0 flex-1" />
        <button type="submit" className="ds-filled ds-tap min-h-11 px-5 text-[0.9rem]">
          Find
        </button>
      </form>
      {/* Everyone, as a spreadsheet: for follow ups. Only message the ones with "yes" under WhatsApp OK. */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[0.82rem]" style={{ color: "var(--ds-text-muted)" }}>
          Newest first. Tap someone to see their account, give Pass time or make changes.
        </p>
        <a href={apiUrl("/api/admin/users.csv")} download className="ds-tap inline-flex min-h-11 items-center gap-1.5 text-[0.85rem] font-semibold" style={{ color: "var(--ds-accent)" }}>
          Download sign ups (CSV)
        </a>
      </div>
      {notice ? (
        <p role="status" className="rounded-[var(--ds-radius-md)] px-4 py-3 text-[0.88rem]" style={{ background: "var(--ds-accent-soft)" }}>
          {notice}
        </p>
      ) : null}
      {users === null ? null : users.length === 0 ? (
        <p className="py-6 text-center text-[0.9rem]" style={{ color: "var(--ds-text-muted)" }}>
          No one found.
        </p>
      ) : (
        <ul className="ds-card divide-y overflow-hidden" style={{ borderColor: "var(--ds-border)" }}>
          {users.map((user) => (
            <li key={user.id}>
              <button type="button" onClick={() => setOpenId(user.id)} className="ds-tap flex w-full items-center gap-3 px-4 py-3 text-left">
                <span
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-[0.95rem] font-semibold"
                  style={{ background: "var(--ds-accent-soft)", color: "var(--ds-accent)" }}
                  aria-hidden="true"
                >
                  {(user.fullName || user.email).trim().charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{user.fullName || user.email}</span>
                  <span className="block truncate text-[0.8rem]" style={{ color: "var(--ds-text-secondary)" }}>
                    {user.email}
                    {user.phone ? ` · ${user.phone}${user.whatsappOptIn ? " (WhatsApp OK)" : ""}` : ""}
                  </span>
                  <PassChip pass={user.pass} />
                </span>
                <IconChevronRight className="h-4 w-4 shrink-0" style={{ color: "var(--ds-text-muted)" }} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
