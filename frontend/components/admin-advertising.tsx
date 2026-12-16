"use client";

import { useEffect, useState } from "react";

import { apiFetch } from "@/lib/api";

// Admin → Advertising (backend/src/routes/admin-insights.ts): Meta's Pixel
// and Conversions API, which events Meta may get, consent, and the ad
// account for spend. Tokens go to the server and never come back: this page
// only learns whether one is set. Before switching Meta on, check Meta's
// Business Tools terms and the data source category Meta gives the site;
// switch off any event a health and wellness category doesn't allow.

interface Settings {
  enabled: boolean;
  pixelId: string;
  testEventCode: string;
  consentRequired: boolean;
  permittedEvents: string[];
  sendHashedEmail: boolean;
  adAccountId: string;
  capiTokenSet: boolean;
  marketingTokenSet: boolean;
}
interface LogEntry {
  at: string;
  event: string;
  ok: boolean;
  status: number | null;
  detail: string | null;
  test: boolean;
}
interface State {
  settings: Settings;
  events: Array<{ event: string; from: string }>;
  log: LogEntry[];
}
interface Check {
  pixel: { ok: boolean; detail: string };
  adAccount: { ok: boolean; detail: string } | null;
}

const EVENT_HELP: Record<string, string> = {
  PageView: "Someone opened the landing or install page.",
  CompleteRegistration: "Someone created an account.",
  ViewContent: "Someone opened the Pass page.",
  InitiateCheckout: "Someone started paying.",
  Purchase: "A Pass was paid for (with the amount).",
};

function Toggle({ checked, onChange, label, help }: { checked: boolean; onChange: (value: boolean) => void; label: string; help: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 py-2">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-[var(--ds-accent)]" />
      <span>
        <span className="block text-[0.9rem] font-medium">{label}</span>
        <span className="block text-[0.78rem]" style={{ color: "var(--ds-text-secondary)" }}>
          {help}
        </span>
      </span>
    </label>
  );
}

export function AdminAdvertising() {
  const [state, setState] = useState<State | null>(null);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [capiToken, setCapiToken] = useState("");
  const [marketingToken, setMarketingToken] = useState("");
  const [busy, setBusy] = useState<"" | "save" | "check" | "test">("");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [check, setCheck] = useState<Check | null>(null);

  const adopt = (next: State) => {
    setState(next);
    setDraft(next.settings);
  };

  useEffect(() => {
    apiFetch("/api/admin/advertising", { cache: "no-store" })
      .then(async (response) => (response.ok ? adopt((await response.json()) as State) : setNotice({ ok: false, text: "Couldn't load the settings." })))
      .catch(() => setNotice({ ok: false, text: "Couldn't load the settings." }));
  }, []);

  const save = async (extra: Record<string, unknown> = {}) => {
    if (!draft) return;
    setBusy("save");
    setNotice(null);
    try {
      const response = await apiFetch("/api/admin/advertising", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: draft.enabled,
          pixelId: draft.pixelId,
          testEventCode: draft.testEventCode,
          consentRequired: draft.consentRequired,
          permittedEvents: draft.permittedEvents,
          sendHashedEmail: draft.sendHashedEmail,
          adAccountId: draft.adAccountId,
          ...(capiToken ? { capiToken } : {}),
          ...(marketingToken ? { marketingToken } : {}),
          ...extra,
        }),
      });
      const body = (await response.json()) as State & { error?: string };
      if (!response.ok) throw new Error(body.error ?? "That didn't save.");
      adopt(body);
      setCapiToken("");
      setMarketingToken("");
      setNotice({ ok: true, text: "Saved. Changes reach the app on each visitor's next page load." });
    } catch (problem) {
      setNotice({ ok: false, text: problem instanceof Error ? problem.message : "That didn't save." });
    } finally {
      setBusy("");
    }
  };

  const runCheck = async () => {
    setBusy("check");
    setCheck(null);
    try {
      const response = await apiFetch("/api/admin/advertising/check", { method: "POST" });
      setCheck((await response.json()) as Check);
    } catch {
      setNotice({ ok: false, text: "Couldn't run the check." });
    } finally {
      setBusy("");
    }
  };

  const sendTest = async () => {
    setBusy("test");
    setNotice(null);
    try {
      const response = await apiFetch("/api/admin/advertising/test", { method: "POST" });
      const body = (await response.json()) as { sent: boolean; reason: string | null };
      setNotice(
        body.sent
          ? { ok: true, text: "Test PageView sent. Look for it in Events Manager → Test events within a minute." }
          : { ok: false, text: `Not sent: ${body.reason ?? "unknown reason"}.` },
      );
      const refreshed = await apiFetch("/api/admin/advertising", { cache: "no-store" });
      if (refreshed.ok) setState((await refreshed.json()) as State);
    } catch {
      setNotice({ ok: false, text: "Couldn't send the test." });
    } finally {
      setBusy("");
    }
  };

  if (!state || !draft) {
    return (
      <p className="py-6 text-center text-[0.9rem]" style={{ color: notice ? "var(--ds-error)" : "var(--ds-text-muted)" }}>
        {notice?.text ?? "Loading"}
      </p>
    );
  }

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => setDraft((current) => (current ? { ...current, [key]: value } : current));
  const card = "space-y-2 rounded-[var(--ds-radius-lg,20px)] p-4";
  const label = "block text-[0.8rem] font-medium";
  const hint = "text-[0.75rem]";

  return (
    <div className="space-y-4">
      <div className={card} style={{ background: "var(--ds-accent-soft)" }}>
        <p className="text-[0.85rem]">
          <strong>Meta is {state.settings.enabled ? "on" : "off"}.</strong> Meta only ever gets the events ticked below, and never anything about Pauses, feelings, Moments, Practice or reminders. With consent required, nothing goes to Meta for a visitor who hasn&apos;t said yes in the cookie banner.
        </p>
      </div>

      <section className={card} style={{ background: "var(--ds-surface)" }} aria-labelledby="meta-connection">
        <h2 id="meta-connection" className="text-[1rem] font-semibold">
          Pixel and Conversions API
        </h2>
        <Toggle checked={draft.enabled} onChange={(value) => set("enabled", value)} label="Send events to Meta" help="Loads the Pixel on public pages and sends the same events from the server (Conversions API), counted once." />
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label}>
            Pixel id
            <input value={draft.pixelId} onChange={(event) => set("pixelId", event.target.value.trim())} inputMode="numeric" placeholder="e.g. 123456789012345" className="ds-field mt-1 w-full" />
            <span className={hint} style={{ color: "var(--ds-text-muted)" }}>
              Events Manager → Data sources → your Pixel.
            </span>
          </label>
          <label className={label}>
            Conversions API access token {state.settings.capiTokenSet ? "(set)" : "(not set)"}
            <input value={capiToken} onChange={(event) => setCapiToken(event.target.value)} type="password" autoComplete="off" placeholder={state.settings.capiTokenSet ? "Leave empty to keep it" : "Paste the token"} className="ds-field mt-1 w-full" />
            <span className={hint} style={{ color: "var(--ds-text-muted)" }}>
              Events Manager → Settings → Conversions API → Generate access token. Stored encrypted; never shown again.
            </span>
          </label>
          <label className={label}>
            Test Event Code
            <input value={draft.testEventCode} onChange={(event) => set("testEventCode", event.target.value.trim())} placeholder="e.g. TEST12345" className="ds-field mt-1 w-full" />
            <span className={hint} style={{ color: "var(--ds-text-muted)" }}>
              While testing only: every event then shows under Test events instead of counting. Empty it before ads run.
            </span>
          </label>
        </div>
        {state.settings.capiTokenSet ? (
          <button type="button" onClick={() => void save({ clearCapiToken: true })} disabled={busy !== ""} className="ds-tap min-h-9 text-[0.8rem] font-semibold" style={{ color: "var(--ds-error)" }}>
            Remove the Conversions API token
          </button>
        ) : null}
      </section>

      <section className={card} style={{ background: "var(--ds-surface)" }} aria-labelledby="meta-events">
        <h2 id="meta-events" className="text-[1rem] font-semibold">
          Events Meta may get
        </h2>
        <p className={hint} style={{ color: "var(--ds-text-secondary)" }}>
          Untick any event Meta doesn&apos;t allow for the data source category it gives Inner Pause (health and wellness sites can be limited).
        </p>
        {state.events.map(({ event }) => (
          <Toggle
            key={event}
            checked={draft.permittedEvents.includes(event)}
            onChange={(value) => set("permittedEvents", value ? [...draft.permittedEvents, event] : draft.permittedEvents.filter((item) => item !== event))}
            label={event}
            help={EVENT_HELP[event] ?? ""}
          />
        ))}
      </section>

      <section className={card} style={{ background: "var(--ds-surface)" }} aria-labelledby="meta-consent">
        <h2 id="meta-consent" className="text-[1rem] font-semibold">
          Consent and matching
        </h2>
        <Toggle checked={draft.consentRequired} onChange={(value) => set("consentRequired", value)} label="Ask before measuring ads (recommended)" help="The cookie banner asks first; no Pixel and no server events for anyone who hasn't agreed." />
        <Toggle checked={draft.sendHashedEmail} onChange={(value) => set("sendHashedEmail", value)} label="Send hashed email for better matching" help="The account's email, scrambled with SHA-256, only for people who agreed. Off by default." />
      </section>

      <section className={card} style={{ background: "var(--ds-surface)" }} aria-labelledby="meta-spend">
        <h2 id="meta-spend" className="text-[1rem] font-semibold">
          Ad spend for Analytics
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label}>
            Ad account id
            <input value={draft.adAccountId} onChange={(event) => set("adAccountId", event.target.value.trim())} placeholder="act_1234567890" className="ds-field mt-1 w-full" />
            <span className={hint} style={{ color: "var(--ds-text-muted)" }}>
              Ads Manager → the account menu. Spend should be in rupees.
            </span>
          </label>
          <label className={label}>
            Marketing API token (ads_read) {state.settings.marketingTokenSet ? "(set)" : "(not set)"}
            <input value={marketingToken} onChange={(event) => setMarketingToken(event.target.value)} type="password" autoComplete="off" placeholder={state.settings.marketingTokenSet ? "Leave empty to keep it" : "Optional: else the Conversions API token is tried"} className="ds-field mt-1 w-full" />
            <span className={hint} style={{ color: "var(--ds-text-muted)" }}>
              A system user token with ads_read on the ad account (Business settings → System users).
            </span>
          </label>
        </div>
        {state.settings.marketingTokenSet ? (
          <button type="button" onClick={() => void save({ clearMarketingToken: true })} disabled={busy !== ""} className="ds-tap min-h-9 text-[0.8rem] font-semibold" style={{ color: "var(--ds-error)" }}>
            Remove the Marketing API token
          </button>
        ) : null}
      </section>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void save()} disabled={busy !== ""} className="ds-filled ds-tap min-h-11 px-5 text-[0.9rem] disabled:opacity-55">
          {busy === "save" ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={() => void runCheck()} disabled={busy !== ""} className="ds-tap min-h-11 rounded-full border px-4 text-[0.9rem] font-semibold disabled:opacity-55" style={{ borderColor: "var(--ds-border)" }}>
          {busy === "check" ? "Checking…" : "Check connection"}
        </button>
        <button type="button" onClick={() => void sendTest()} disabled={busy !== "" || !state.settings.testEventCode} title={state.settings.testEventCode ? undefined : "Save a Test Event Code first"} className="ds-tap min-h-11 rounded-full border px-4 text-[0.9rem] font-semibold disabled:opacity-55" style={{ borderColor: "var(--ds-border)" }}>
          {busy === "test" ? "Sending…" : "Send a test event"}
        </button>
      </div>
      <p role="status" aria-live="polite" className="min-h-[1.2em] text-[0.85rem]" style={{ color: notice && !notice.ok ? "var(--ds-error)" : "var(--ds-text-secondary)" }}>
        {notice?.text ?? ""}
      </p>

      {check ? (
        <section className={card} style={{ background: "var(--ds-surface)" }} aria-label="Connection check">
          <p className="text-[0.85rem]">
            <strong>{check.pixel.ok ? "✓ Pixel and token work" : "✗ Pixel"}</strong>: {check.pixel.detail}
          </p>
          <p className="text-[0.85rem]">
            <strong>{check.adAccount === null ? "Ad account" : check.adAccount.ok ? "✓ Ad account" : "✗ Ad account"}</strong>: {check.adAccount?.detail ?? "Not set: Analytics shows ad spend as unavailable."}
          </p>
        </section>
      ) : null}

      <section className={card} style={{ background: "var(--ds-surface)" }} aria-labelledby="meta-log">
        <h2 id="meta-log" className="text-[1rem] font-semibold">
          Recent server events (last 14 days)
        </h2>
        {state.log.length === 0 ? (
          <p className={hint} style={{ color: "var(--ds-text-muted)" }}>
            None sent yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[0.8rem]">
              <thead style={{ color: "var(--ds-text-secondary)" }}>
                <tr>
                  <th className="py-1 pr-3 font-medium">When</th>
                  <th className="py-1 pr-3 font-medium">Event</th>
                  <th className="py-1 pr-3 font-medium">Result</th>
                  <th className="py-1 font-medium">Detail</th>
                </tr>
              </thead>
              <tbody>
                {state.log.map((entry, index) => (
                  <tr key={`${entry.at}-${index}`} className="border-t" style={{ borderColor: "var(--ds-border)" }}>
                    <td className="whitespace-nowrap py-1 pr-3">{new Date(entry.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</td>
                    <td className="py-1 pr-3">
                      {entry.event}
                      {entry.test ? " (test)" : ""}
                    </td>
                    <td className="py-1 pr-3">{entry.ok ? "✓ Accepted" : `✗ ${entry.status ?? "Failed"}`}</td>
                    <td className="py-1">{entry.detail ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
