"use client";

import { useCallback, useEffect, useState } from "react";

import { apiFetch } from "@/lib/api";
import { formatPassDate } from "@/lib/pass-summary";
import { AdminUserAccount } from "@/components/admin-user-account";
import { IconChevronRight } from "@/components/pause-icons";

// Admin → Invites (backend/src/routes/admin.ts /invites, invite-store.ts).
// A link gives each new person a few days of full access, for a set number
// of places (one per account). Each link opens to who used it and what
// they've done since.

type Status = "open" | "full" | "ended" | "unknown";

interface Invite {
  id: string;
  code: string;
  label: string;
  days: number;
  places: number;
  used: number;
  status: Status;
  endsAt: string | null;
  endedAt: string | null;
  createdAt: string;
}

interface Person {
  userId: string;
  name: string;
  email: string;
  joinedAt: string;
  until: string;
  accessOn: boolean;
  pausesStarted: number;
  pausesFinished: number;
  appOpens: number;
  daysActive: number;
  lastActive: string | null;
  boughtPass: boolean;
  deleted: boolean;
}

interface Detail {
  invite: Invite;
  people: Person[];
  summary: { joined: number; active: number; pausesStarted: number; pausesFinished: number; boughtPass: number };
}

const STATUS_TEXT: Record<Status, string> = { open: "Open", full: "Full", ended: "Ended", unknown: "Unknown" };
const STATUS_TONE: Record<Status, string> = {
  open: "var(--ds-success)",
  full: "var(--ds-text-secondary)",
  ended: "var(--ds-text-muted)",
  unknown: "var(--ds-text-muted)",
};

const linkFor = (code: string) => `${typeof window === "undefined" ? "https://theinnerpause.com" : window.location.origin}/invite/${code}`;
const day = (iso: string) => formatPassDate(new Date(iso));

function CopyLink({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const link = linkFor(code);
  return (
    <div className="flex items-center gap-2">
      <code className="min-w-0 flex-1 truncate rounded-[var(--ds-radius-sm)] px-2 py-2 text-[0.8rem]" style={{ background: "var(--ds-surface)" }}>
        {link}
      </code>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard?.writeText(link).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          });
        }}
        className="ds-tap min-h-11 shrink-0 rounded-full px-3 text-[0.85rem] font-semibold"
        style={{ color: "var(--ds-accent)" }}
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

function NewInvite({ onMade }: { onMade: (invite: Invite) => void }) {
  const [label, setLabel] = useState("");
  const [code, setCode] = useState("");
  const [places, setPlaces] = useState("10");
  const [days, setDays] = useState("7");
  const [endsOn, setEndsOn] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const make = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await apiFetch("/api/admin/invites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label,
          code: code.trim() || undefined,
          places: Number(places),
          days: Number(days),
          // The end of that day in India.
          endsAt: endsOn ? `${endsOn}T23:59:59+05:30` : undefined,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Couldn't make the link.");
      setLabel("");
      setCode("");
      setEndsOn("");
      onMade(body.invite as Invite);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn't make the link.");
    } finally {
      setBusy(false);
    }
  };

  const text = (id: string, title: string, help: string, value: string, onChange: (value: string) => void, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label htmlFor={id} className="block">
      <span className="block text-[0.9rem] font-medium">{title}</span>
      <span className="block text-[0.78rem]" style={{ color: "var(--ds-text-secondary)" }}>
        {help}
      </span>
      <input id={id} value={value} onChange={(event) => onChange(event.target.value)} className="ds-field mt-2 w-full" {...extra} />
    </label>
  );

  return (
    <form onSubmit={make} className="ds-card space-y-4 px-4 py-4" aria-label="New invite link">
      <div>
        <h2 className="ds-h3">New invite link</h2>
        <p className="mt-1 text-[0.85rem]" style={{ color: "var(--ds-text-secondary)" }}>
          Each place is one account. People who already have a Pass don&apos;t use a place. When it&apos;s full, others get the normal trial.
        </p>
      </div>
      {text("invite-label", "Name", "Only you see this, e.g. Friends group", label, setLabel, { maxLength: 80 })}
      <div className="grid grid-cols-2 gap-3">
        {text("invite-places", "Places", "How many accounts", places, (value) => setPlaces(value.replace(/[^\d]/g, "")), { inputMode: "numeric" })}
        {text("invite-days", "Days of access", "Each, from when they join", days, (value) => setDays(value.replace(/[^\d]/g, "")), { inputMode: "numeric" })}
      </div>
      {text("invite-code", "Code (optional)", "Letters and numbers. Left empty, one is made up", code, (value) => setCode(value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 24)), {
        autoCapitalize: "characters",
        spellCheck: false,
      })}
      {text("invite-ends", "Last day (optional)", "After this day the link stops, even with places left", endsOn, setEndsOn, { type: "date" })}
      {error ? (
        <p role="status" className="text-[0.85rem]" style={{ color: "var(--ds-error)" }}>
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={busy || !places || !days} className="ds-filled ds-tap min-h-11 px-6 disabled:opacity-50">
        {busy ? "Making" : "Make the link"}
      </button>
    </form>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="ds-card px-3 py-3">
      <p className="text-[1.3rem] font-semibold tabular-nums">{value}</p>
      <p className="text-[0.75rem]" style={{ color: "var(--ds-text-secondary)" }}>
        {label}
      </p>
    </div>
  );
}

function InviteDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openUser, setOpenUser] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);

  const load = useCallback(async () => {
    const response = await apiFetch(`/api/admin/invites/${id}`, { cache: "no-store" }).catch(() => null);
    if (!response?.ok) {
      setError("Couldn't load this link.");
      return;
    }
    setDetail((await response.json()) as Detail);
  }, [id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads from the API
    void load();
  }, [load]);

  const end = async () => {
    if (ending || !window.confirm("End this link now? Nobody new can join. People already in keep their days.")) return;
    setEnding(true);
    const response = await apiFetch(`/api/admin/invites/${id}/end`, { method: "POST" }).catch(() => null);
    setEnding(false);
    if (!response?.ok) setError("Couldn't end the link.");
    await load();
  };

  if (openUser) return <AdminUserAccount userId={openUser} onBack={() => setOpenUser(null)} />;

  const back = (
    <button type="button" onClick={onBack} className="ds-tap -ml-1 inline-flex min-h-11 items-center gap-1 rounded-full pr-3 text-[0.88rem] font-semibold" style={{ color: "var(--ds-accent)" }}>
      <IconChevronRight className="h-4 w-4" style={{ transform: "scaleX(-1)" }} />
      All links
    </button>
  );

  if (!detail) {
    return (
      <section className="space-y-3" aria-label="Invite link">
        {back}
        <p role="status" className="text-[0.9rem]" style={{ color: error ? "var(--ds-error)" : "var(--ds-text-secondary)" }}>
          {error ?? "Loading…"}
        </p>
      </section>
    );
  }

  const { invite, people, summary } = detail;
  return (
    <section className="space-y-4" aria-label={`Invite link ${invite.code}`}>
      {back}
      <div className="ds-card space-y-3 px-4 py-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="ds-h3">{invite.label || invite.code}</h2>
            <p className="text-[0.82rem]" style={{ color: "var(--ds-text-secondary)" }}>
              {invite.code} · {invite.days} days each · made {day(invite.createdAt)}
              {invite.endedAt ? ` · ended ${day(invite.endedAt)}` : invite.endsAt ? ` · last day ${day(invite.endsAt)}` : ""}
            </p>
          </div>
          <span className="shrink-0 text-[0.82rem] font-semibold" style={{ color: STATUS_TONE[invite.status] }}>
            {STATUS_TEXT[invite.status]}
          </span>
        </div>
        <CopyLink code={invite.code} />
        {invite.status === "open" || invite.status === "full" ? (
          <button type="button" onClick={end} disabled={ending} className="ds-tap min-h-11 rounded-full px-1 text-[0.85rem] font-semibold disabled:opacity-50" style={{ color: "var(--ds-error)" }}>
            {ending ? "Ending" : "End this link now"}
          </button>
        ) : null}
        {error ? (
          <p role="status" className="text-[0.85rem]" style={{ color: "var(--ds-error)" }}>
            {error}
          </p>
        ) : null}
      </div>

      <div className="grid grid-cols-3 gap-2.5">
        <Stat label={`of ${invite.places} places used`} value={summary.joined} />
        <Stat label="did a Pause" value={summary.active} />
        <Stat label="bought the Pass" value={summary.boughtPass} />
        <Stat label="Pauses started" value={summary.pausesStarted} />
        <Stat label="Pauses finished" value={summary.pausesFinished} />
        <Stat label="finish rate" value={summary.pausesStarted ? `${Math.round((summary.pausesFinished / summary.pausesStarted) * 100)}%` : "–"} />
      </div>

      <div className="space-y-2">
        <h3 className="ds-h3">Who joined</h3>
        {people.length === 0 ? (
          <p className="text-[0.88rem]" style={{ color: "var(--ds-text-secondary)" }}>
            Nobody yet. Share the link above.
          </p>
        ) : (
          <ul className="space-y-2">
            {people.map((person) => (
              <li key={person.userId}>
                <button
                  type="button"
                  disabled={person.deleted}
                  onClick={() => setOpenUser(person.userId)}
                  className="ds-card ds-tap block w-full px-4 py-3 text-left disabled:opacity-60"
                  aria-label={`Open ${person.name || person.email}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{person.name || person.email}</p>
                      {person.name ? (
                        <p className="truncate text-[0.8rem]" style={{ color: "var(--ds-text-secondary)" }}>
                          {person.email}
                        </p>
                      ) : null}
                    </div>
                    <span className="shrink-0 text-[0.78rem] font-semibold" style={{ color: person.boughtPass ? "var(--ds-success)" : person.accessOn ? "var(--ds-accent)" : "var(--ds-text-muted)" }}>
                      {person.deleted ? "Account deleted" : person.boughtPass ? "Bought the Pass" : person.accessOn ? `Free till ${day(person.until)}` : `Ended ${day(person.until)}`}
                    </span>
                  </div>
                  <p className="mt-2 text-[0.8rem] tabular-nums" style={{ color: "var(--ds-text-secondary)" }}>
                    Joined {day(person.joinedAt)} · {person.pausesStarted} started · {person.pausesFinished} finished · {person.daysActive} {person.daysActive === 1 ? "day" : "days"} active · {person.appOpens} opens
                  </p>
                  <p className="text-[0.8rem]" style={{ color: "var(--ds-text-muted)" }}>
                    {person.lastActive ? `Last seen ${day(person.lastActive)}` : "Not seen since joining"}
                  </p>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

export function AdminInvites() {
  const [invites, setInvites] = useState<Invite[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const response = await apiFetch("/api/admin/invites", { cache: "no-store" }).catch(() => null);
    if (!response?.ok) {
      setError("Couldn't load the invite links.");
      setInvites([]);
      return;
    }
    setInvites(((await response.json()) as { invites: Invite[] }).invites);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads from the API
    void load();
  }, [load]);

  if (openId) {
    return (
      <InviteDetail
        id={openId}
        onBack={() => {
          setOpenId(null);
          void load();
        }}
      />
    );
  }

  return (
    <section className="space-y-4" aria-label="Invites">
      <div className="space-y-2">
        <h2 className="ds-h3">Links</h2>
        {error ? (
          <p role="status" className="text-[0.85rem]" style={{ color: "var(--ds-error)" }}>
            {error}
          </p>
        ) : invites === null ? (
          <p className="text-[0.88rem]" style={{ color: "var(--ds-text-secondary)" }}>
            Loading…
          </p>
        ) : invites.length === 0 ? (
          <p className="text-[0.88rem]" style={{ color: "var(--ds-text-secondary)" }}>
            No links yet. Make one below.
          </p>
        ) : (
          <ul className="space-y-2">
            {invites.map((invite) => (
              <li key={invite.id} className="ds-card space-y-2 px-4 py-3">
                <button type="button" onClick={() => setOpenId(invite.id)} className="ds-tap flex w-full items-center justify-between gap-3 text-left" aria-label={`Open link ${invite.label || invite.code}`}>
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{invite.label || invite.code}</p>
                    <p className="text-[0.8rem] tabular-nums" style={{ color: "var(--ds-text-secondary)" }}>
                      {invite.code} · {invite.used} of {invite.places} used · {invite.days} days each
                    </p>
                  </div>
                  <span className="flex shrink-0 items-center gap-1 text-[0.82rem] font-semibold" style={{ color: STATUS_TONE[invite.status] }}>
                    {STATUS_TEXT[invite.status]}
                    <IconChevronRight className="h-4 w-4" />
                  </span>
                </button>
                {invite.status === "open" ? <CopyLink code={invite.code} /> : null}
              </li>
            ))}
          </ul>
        )}
      </div>
      <NewInvite
        onMade={(invite) => {
          setInvites((list) => [invite, ...(list ?? [])]);
        }}
      />
    </section>
  );
}
