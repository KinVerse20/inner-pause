"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { RoutineReminderRows } from "@/components/daily-routines";
import { IconBell } from "@/components/pause-icons";
import { PauseShell } from "@/components/pause-shell";
import { YouScreenHeader } from "@/components/settings-row";
import { ToggleSwitch } from "@/components/toggle-switch";
import { installPlatform, isStandalone } from "@/lib/install-prompt";
import { CALM_DAYS_OPTIONS, CALM_EARLIEST, CALM_LATEST, DEFAULT_KINDS, NOTIFICATION_KINDS, type CalmDays, type NotificationKind } from "@/lib/notification-preferences";
import { findProgramme } from "@/lib/programme-data";
import {
  changeNotificationSettings,
  changeReminder,
  enableNotifications,
  followPracticeNotificationsSetting,
  readPushStatus,
  reminderDetailsShown,
  sendTestNotification,
  type PushStatus,
} from "@/lib/programme-notifications";
import { activeProgramme, readProgrammeState, type ProgrammeEnrollment } from "@/lib/programme-storage";

// You -> Notifications (founder's feedback, 15 Dec 2026): one main switch,
// then a switch for each of the five kinds (lib/notification-preferences.ts).
// Everything is checked live: what this browser allows, whether Inner
// Pause's server can send, and what the server has for this device
// (lib/programme-notifications.ts). Permission is only ever asked on a tap,
// and a "no" is respected.

type Tone = "good" | "warn" | "off";

const TONE_COLOR: Record<Tone, string> = {
  good: "var(--ds-success)",
  warn: "var(--ds-warning)",
  off: "var(--ds-text-muted)",
};

function StatusRow({ label, value, tone, help }: { label: string; value: string; tone: Tone; help?: React.ReactNode }) {
  return (
    <div className="py-2.5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[0.85rem]" style={{ color: "var(--ds-text-secondary)" }}>
          {label}
        </span>
        <span className="flex items-center gap-1.5 text-right text-[0.85rem] font-semibold">
          <span aria-hidden className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: TONE_COLOR[tone] }} />
          {value}
        </span>
      </div>
      {help ? (
        <p className="mt-1 text-[0.78rem]" style={{ color: "var(--ds-text-secondary)" }}>
          {help}
        </p>
      ) : null}
    </div>
  );
}

/**
 * When a notification is sent but doesn't show: the browser allows it, but
 * the phone or computer itself is holding it back.
 */
function notShowingHelp() {
  const platform = installPlatform();
  if (platform === "ios") return "Didn't see it? On iPhone, check Settings → Notifications → Inner Pause → Allow Notifications, and that Focus or Do Not Disturb is off.";
  if (platform === "android") return "Didn't see it? On Android, check Settings → Notifications (or Apps → Chrome → Notifications) and that Do Not Disturb is off.";
  const agent = typeof navigator === "undefined" ? "" : navigator.userAgent;
  const browser = /Edg\//.test(agent) ? "Microsoft Edge" : /Firefox\//.test(agent) ? "Firefox" : /Chrome\//.test(agent) ? "Google Chrome" : "Safari";
  if (/Mac OS X/.test(agent)) return `Didn't see it? On a Mac, open System Settings → Notifications → ${browser} and turn on Allow notifications, and check that Focus is off.`;
  if (/Windows/.test(agent)) return `Didn't see it? On Windows, open Settings → System → Notifications and turn them on for ${browser}, and check that Do Not Disturb is off.`;
  return "Didn't see it? Check that your computer's own notification settings allow this browser, and that Do Not Disturb is off.";
}

/** Where to allow notifications again, for this kind of device. */
function unblockHelp() {
  const platform = installPlatform();
  if (platform === "ios") return "On iPhone: Settings → Notifications → Inner Pause → Allow Notifications.";
  if (platform === "android") {
    return isStandalone()
      ? "On Android: press and hold the Inner Pause icon → App info → Notifications → Allow."
      : "In Chrome: tap the icon left of the address → Permissions → Notifications → Allow.";
  }
  return "In your browser: click the icon left of the address → Notifications → Allow, then reload this page.";
}

function deviceRow(status: PushStatus) {
  switch (status.support) {
    case "ios-needs-install":
      return {
        value: "Add to Home Screen first",
        tone: "warn" as Tone,
        help: (
          <>
            iPhone shows notifications only for apps on the Home Screen (iOS 16.4 or later).{" "}
            <Link href="/install" className="underline">
              How to add Inner Pause
            </Link>
          </>
        ),
      };
    case "ios-too-old":
      return { value: "Not on this iOS", tone: "off" as Tone, help: "Notifications need iOS 16.4 or later. Update in Settings → General → Software Update." };
    case "in-app":
      return {
        value: "Not in this browser",
        tone: "warn" as Tone,
        help: (
          <>
            Instagram&apos;s browser can&apos;t show notifications.{" "}
            <Link href="/install" className="underline">
              Open Inner Pause in Safari or Chrome
            </Link>
          </>
        ),
      };
    case "unsupported":
      return { value: "Not supported", tone: "off" as Tone, help: "This browser can't show notifications. Chrome, Edge, Firefox or Safari can." };
    default:
      if (status.permission === "granted") return { value: "Allowed", tone: "good" as Tone, help: "This browser lets Inner Pause send notifications. The switch above decides whether we do." };
      if (status.permission === "denied") return { value: "Blocked", tone: "warn" as Tone, help: unblockHelp() };
      return { value: "Not asked yet", tone: "off" as Tone, help: "Your phone asks when you turn notifications on." };
  }
}

/** Why the main switch can't be turned on here, in words; null when it can. */
function blockedReason(status: PushStatus): string | null {
  if (status.configured === null) return "You seem to be offline. Connect, then come back here.";
  if (status.support !== "ok") return null; // The device row explains it.
  if (status.configured === false) return "Inner Pause can't send notifications just yet. We're switching them on; this will work soon.";
  if (!status.signedIn) return "Sign in to get notifications.";
  return null;
}

const label = "px-1 text-[0.75rem] font-semibold uppercase tracking-[0.06em]";

export function YouNotificationsScreen() {
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [enrollment, setEnrollment] = useState<ProgrammeEnrollment | null>(null);
  const [details, setDetails] = useState(false);
  const [time, setTime] = useState("20:00");
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const refresh = useCallback(async () => {
    setStatus(await readPushStatus());
  }, []);

  useEffect(() => {
    const current = activeProgramme(readProgrammeState());
    const active = current && current.status === "active" ? current : null;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEnrollment(active);
    if (active) setTime(active.reminderTime);
    setDetails(reminderDetailsShown());
    void refresh();
    // Coming back from the phone's settings (permission changed there).
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh]);

  const run = async (key: string, work: () => Promise<{ ok: boolean; message: string } | void>, quietOnSuccess = false) => {
    setBusy(key);
    setNotice(null);
    const result = await work();
    if (result && (!result.ok || !quietOnSuccess)) setNotice({ ok: result.ok, text: result.message });
    setBusy("");
    void refresh();
  };

  const device = status ? deviceRow(status) : null;
  const blocked = status ? blockedReason(status) : null;
  const on = Boolean(status && status.permission === "granted" && status.subscribed && status.device?.active && status.device.enabled);
  const kinds = status?.device?.kinds ?? DEFAULT_KINDS;
  const canSwitch = Boolean(status && status.support === "ok" && !blocked && status.permission !== "denied");
  const pathName = enrollment ? (findProgramme(enrollment.issueId)?.title ?? "Practice") : null;

  const toggleMain = (next: boolean) =>
    run("main", () => (next ? enableNotifications() : changeNotificationSettings({ enabled: false })), !next);
  const toggleKind = (kind: NotificationKind, next: boolean) =>
    run(kind, () => (kind === "practice" ? followPracticeNotificationsSetting(next) : changeNotificationSettings({ kinds: { [kind]: next } })), true);
  const saveCalmDays = (value: CalmDays) => void run("calmDays", () => changeNotificationSettings({ calmDays: value }), true);
  const saveKindTime = (field: "gentleTime" | "eveningTime", value: string) => {
    if (!/^\d{2}:\d{2}$/.test(value)) return;
    // Quiet hours: daily calm only between 7:00 am and 10:30 pm.
    if (field === "gentleTime" && (value < CALM_EARLIEST || value > CALM_LATEST)) {
      setNotice({ ok: false, text: "Daily calm can be between 7:00 am and 10:30 pm." });
      return;
    }
    void run(field, () => changeNotificationSettings({ [field]: value }), true);
  };

  // Saves as soon as it changes, like the other times (no Save button).
  const savePracticeTime = (value: string) => {
    setTime(value);
    if (!/^\d{2}:\d{2}$/.test(value)) return;
    void run("time", () => changeReminder({ reminderTime: value }), true);
  };

  const runTest = async () => {
    setBusy("test");
    setNotice({ ok: true, text: "Turning on notifications. The first time can take up to 30 seconds." });
    const result = await sendTestNotification();
    setNotice({ ok: result.ok, text: result.message });
    setBusy("");
    void refresh();
  };

  const toggleDetails = async (next: boolean) => {
    setDetails(next);
    await run("details", () => changeReminder({ details: next }), true);
  };

  return (
    <PauseShell>
      <div className="space-y-6 pb-4 pt-2">
        <YouScreenHeader title="Notifications" Icon={IconBell} tone="var(--ds-outcome-confidence)" />

        <section className="space-y-2">
          <h2 className={label} style={{ color: "var(--ds-text-muted)" }}>
            This device
          </h2>
          <div className="rounded-[var(--ds-radius-md)] px-4 py-1.5" style={{ background: "var(--ds-surface)" }}>
            {status && device ? (
              <>
                <div className="flex items-center gap-3 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[0.95rem] font-semibold">Notifications</span>
                    <span className="block text-[0.76rem]" style={{ color: "var(--ds-text-secondary)" }}>
                      {on ? "On. Choose which ones you want below." : "Off. Turn on to choose which ones you get."}
                    </span>
                  </span>
                  <ToggleSwitch checked={on} onChange={toggleMain} label="Notifications" disabled={busy === "main" || (!on && !canSwitch)} />
                </div>
                <div className="border-t" style={{ borderColor: "var(--ds-border)" }}>
                  <StatusRow label="Browser permission" value={device.value} tone={device.tone} help={on && status.permission === "granted" ? undefined : device.help} />
                </div>
                {blocked ? (
                  <p className="border-t py-2.5 text-[0.8rem]" style={{ borderColor: "var(--ds-border)", color: "var(--ds-text-secondary)" }}>
                    {blocked}
                  </p>
                ) : null}
                {busy === "main" ? (
                  <p className="pb-2.5 text-[0.78rem]" style={{ color: "var(--ds-text-secondary)" }}>
                    Connecting this phone. The first time can take up to 30 seconds.
                  </p>
                ) : null}
              </>
            ) : (
              <p className="py-3 text-[0.85rem]" style={{ color: "var(--ds-text-secondary)" }}>
                Checking this device…
              </p>
            )}
          </div>
          <p role="status" aria-live="polite" className="min-h-[1.2em] px-1 text-[0.8rem]" style={{ color: notice && !notice.ok ? "var(--ds-error)" : "var(--ds-text-secondary)" }}>
            {notice?.text ?? ""}
          </p>
        </section>

        {on && status?.device ? (
          <>
            <section className="space-y-2">
              <h2 className={label} style={{ color: "var(--ds-text-muted)" }}>
                What to send
              </h2>
              <div className="divide-y rounded-[var(--ds-radius-md)] px-4 py-1" style={{ background: "var(--ds-surface)", borderColor: "var(--ds-border)" }}>
                {NOTIFICATION_KINDS.map((kind) => (
                  <div key={kind.id} className="py-3">
                    <div className="flex items-center gap-3">
                      <span className="min-w-0 flex-1">
                        <span className="block text-[0.9rem] font-medium">{kind.label}</span>
                        <span className="block text-[0.76rem]" style={{ color: "var(--ds-text-secondary)" }}>
                          {kind.id === "practice" && pathName ? `For your ${pathName} path.` : kind.description}
                        </span>
                      </span>
                      <ToggleSwitch checked={kinds[kind.id]} onChange={(next) => toggleKind(kind.id, next)} label={kind.label} disabled={busy === kind.id} />
                    </div>
                    {kind.id === "routine" && kinds.routine ? <RoutineReminderRows /> : null}
                    {kind.id === "gentle" && kinds.gentle ? (
                      <div className="mt-2 flex items-center gap-3">
                        <span className="min-w-0 flex-1 text-[0.82rem]" style={{ color: "var(--ds-text-secondary)" }}>
                          How often
                        </span>
                        <div role="radiogroup" aria-label="How often" className="flex gap-1.5">
                          {CALM_DAYS_OPTIONS.map((option) => {
                            const chosen = (status.device!.calmDays ?? "daily") === option.id;
                            return (
                              <button
                                key={option.id}
                                type="button"
                                role="radio"
                                aria-checked={chosen}
                                disabled={busy === "calmDays"}
                                onClick={() => !chosen && saveCalmDays(option.id)}
                                className="ds-tap min-h-11 rounded-full px-3.5 text-[0.82rem] font-medium"
                                style={chosen ? { background: "var(--ds-accent)", color: "var(--ds-accent-on)" } : { boxShadow: "inset 0 0 0 1px var(--ds-border)" }}
                              >
                                {option.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                    {kind.time && kinds[kind.id] ? (
                      <div className="mt-2 flex items-center gap-3">
                        <label htmlFor={`time-${kind.id}`} className="min-w-0 flex-1 text-[0.82rem]" style={{ color: "var(--ds-text-secondary)" }}>
                          At
                        </label>
                        <input
                          id={`time-${kind.id}`}
                          type="time"
                          defaultValue={status.device![kind.time]}
                          min={kind.id === "gentle" ? CALM_EARLIEST : undefined}
                          max={kind.id === "gentle" ? CALM_LATEST : undefined}
                          onChange={(event) => saveKindTime(kind.time!, event.target.value)}
                          className="min-h-11 rounded-[var(--ds-radius-sm)] border px-3 text-sm"
                          style={{ borderColor: "var(--ds-border)", background: "var(--ds-bg)" }}
                        />
                      </div>
                    ) : null}
                    {kind.id === "practice" && kinds.practice ? (
                      enrollment ? (
                        <div className="mt-2 flex items-center gap-3">
                          <label htmlFor="reminder-time" className="min-w-0 flex-1 text-[0.82rem]" style={{ color: "var(--ds-text-secondary)" }}>
                            At
                          </label>
                          <input
                            id="reminder-time"
                            type="time"
                            value={time}
                            onChange={(event) => savePracticeTime(event.target.value)}
                            className="min-h-11 rounded-[var(--ds-radius-sm)] border px-3 text-sm"
                            style={{ borderColor: "var(--ds-border)", background: "var(--ds-bg)" }}
                          />
                        </div>
                      ) : (
                        <p className="mt-1.5 text-[0.76rem]" style={{ color: "var(--ds-text-muted)" }}>
                          Starts when you begin a{" "}
                          <Link href="/practice" className="underline">
                            Practice path
                          </Link>
                          .
                        </p>
                      )
                    ) : null}
                    {kind.id === "moments" && kinds.moments ? (
                      <p className="mt-1.5 text-[0.76rem]" style={{ color: "var(--ds-text-muted)" }}>
                        Plan one in{" "}
                        <Link href="/moments?mode=before" className="underline">
                          Moments → Coming up
                        </Link>
                        {status.device!.plannedMoments.length ? ` · ${status.device!.plannedMoments.length} planned` : ""}.
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            </section>

            <section className="space-y-2">
              <h2 className={label} style={{ color: "var(--ds-text-muted)" }}>
                Privacy and testing
              </h2>
              <div className="rounded-[var(--ds-radius-md)] px-4 py-1" style={{ background: "var(--ds-surface)" }}>
                <div className="flex items-center gap-3 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[0.9rem] font-medium">Show details on the lock screen</span>
                    <span className="block text-[0.76rem]" style={{ color: "var(--ds-text-secondary)" }}>
                      {details
                        ? "Notifications will show the name of your path or Moment."
                        : "Notifications will not show details, so nobody else can see what they are about."}
                    </span>
                  </span>
                  <ToggleSwitch checked={details} onChange={toggleDetails} label="Show details on the lock screen" disabled={busy === "details"} />
                </div>
                <div className="border-t pb-3 pt-3" style={{ borderColor: "var(--ds-border)" }}>
                  <button
                    type="button"
                    onClick={runTest}
                    disabled={busy === "test"}
                    className="ds-tap min-h-11 w-full rounded-full border px-4 text-sm font-semibold disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ds-accent)]"
                    style={{ borderColor: "var(--ds-border)" }}
                  >
                    {busy === "test" ? "Sending…" : "Send a test notification"}
                  </button>
                  <p className="mt-2 px-1 text-[0.76rem] leading-5" style={{ color: "var(--ds-text-secondary)" }}>
                    {notShowingHelp()}
                  </p>
                </div>
              </div>
            </section>
          </>
        ) : null}
      </div>
    </PauseShell>
  );
}
