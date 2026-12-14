"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { IconBell } from "@/components/pause-icons";
import { PauseShell } from "@/components/pause-shell";
import { YouScreenHeader } from "@/components/settings-row";
import { ToggleSwitch } from "@/components/toggle-switch";
import { installPlatform, isStandalone } from "@/lib/install-prompt";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  NOTIFICATION_CATEGORIES,
  getNotificationPreferences,
  setCategoryEnabled,
  subscribeNotificationPreferences,
  type NotificationPreferencesState,
} from "@/lib/notification-preferences";
import { findProgramme } from "@/lib/programme-data";
import {
  changeReminder,
  followPracticeNotificationsSetting,
  readPushStatus,
  reminderDetailsShown,
  sendTestNotification,
  type PushStatus,
} from "@/lib/programme-notifications";
import { activeProgramme, readProgrammeState, type ProgrammeEnrollment } from "@/lib/programme-storage";

// You -> Notifications. Everything here is checked live: what this browser
// allows, whether Inner Pause's server can send, and what the server has
// for this device's Practice reminder (lib/programme-notifications.ts).
// Permission is only ever asked on a tap (the test button, or starting a
// Practice path), and a "no" is respected.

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
      if (status.permission === "granted") return { value: "Allowed", tone: "good" as Tone };
      if (status.permission === "denied") return { value: "Blocked", tone: "warn" as Tone, help: unblockHelp() };
      return { value: "Not asked yet", tone: "off" as Tone, help: "Your browser asks when you send a test or start a Practice path." };
  }
}

function serverRow(status: PushStatus, enrollment: ProgrammeEnrollment | null) {
  if (status.configured === null) return { value: "Couldn't check", tone: "off" as Tone, help: "You seem to be offline." };
  if (!status.configured) return { value: "Not switched on yet", tone: "off" as Tone, help: "Inner Pause isn't sending reminders yet." };
  if (!status.signedIn) return { value: "Sign in first", tone: "off" as Tone };
  if (status.support !== "ok" || status.permission !== "granted") return { value: "Off", tone: "off" as Tone };
  if (status.reminder?.active && status.subscribed) {
    return { value: `Daily at ${status.reminder.reminderTime}`, tone: "good" as Tone, help: `In your time zone (${status.reminder.timezone}).` };
  }
  if (status.reminder && !status.reminder.active) {
    return { value: "Disconnected", tone: "warn" as Tone, help: "This device stopped taking notifications. Send a test to connect it again." };
  }
  if (enrollment) return { value: "Not connected", tone: "warn" as Tone, help: "Turn on Practice below to get your daily reminder here." };
  return { value: "None yet", tone: "off" as Tone, help: "Reminders come with a Practice path." };
}

export function YouNotificationsScreen() {
  // SSR-safe defaults first, real values read after mount (see
  // components/you-preferences-screen.tsx for why).
  const [preferences, setPreferences] = useState<NotificationPreferencesState>(DEFAULT_NOTIFICATION_PREFERENCES);
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [enrollment, setEnrollment] = useState<ProgrammeEnrollment | null>(null);
  const [details, setDetails] = useState(false);
  const [time, setTime] = useState("20:00");
  const [busy, setBusy] = useState<"" | "test" | "time" | "details" | "practice">("");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const refresh = useCallback(async () => {
    setStatus(await readPushStatus());
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPreferences(getNotificationPreferences());
    const current = activeProgramme(readProgrammeState());
    const active = current && current.status === "active" ? current : null;
    setEnrollment(active);
    if (active) setTime(active.reminderTime);
    setDetails(reminderDetailsShown());
    void refresh();
    // Coming back from the phone's settings (permission changed there).
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    const unsubscribe = subscribeNotificationPreferences(() => setPreferences(getNotificationPreferences()));
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      unsubscribe();
    };
  }, [refresh]);

  const runTest = async () => {
    setBusy("test");
    setNotice({ ok: true, text: "Connecting to this browser's notification service. The first time can take up to half a minute." });
    const result = await sendTestNotification();
    setNotice({ ok: result.ok, text: result.message });
    setBusy("");
    void refresh();
  };

  const saveTime = async () => {
    setBusy("time");
    setNotice(null);
    const result = await changeReminder({ reminderTime: time });
    setNotice({ ok: result.ok, text: result.message });
    setBusy("");
    void refresh();
  };

  const toggleDetails = async (next: boolean) => {
    setDetails(next);
    setBusy("details");
    const result = await changeReminder({ details: next });
    if (!result.ok) setNotice({ ok: false, text: result.message });
    setBusy("");
  };

  const togglePractice = async (next: boolean) => {
    setCategoryEnabled("practice", next);
    setBusy("practice");
    await followPracticeNotificationsSetting(next);
    setBusy("");
    void refresh();
  };

  const device = status ? deviceRow(status) : null;
  const server = status ? serverRow(status, enrollment) : null;
  const canTest = status?.support === "ok" && status.permission !== "denied" && status.configured !== false;
  const pathName = enrollment ? (findProgramme(enrollment.issueId)?.title ?? "Practice") : null;
  const laterCategories = NOTIFICATION_CATEGORIES.filter((category) => category.id !== "practice");

  return (
    <PauseShell>
      <div className="space-y-6 pb-4 pt-2">
        <YouScreenHeader title="Notifications" Icon={IconBell} tone="var(--ds-outcome-confidence)" />

        <section className="space-y-2">
          <h2 className="px-1 text-[0.75rem] font-semibold uppercase tracking-[0.06em]" style={{ color: "var(--ds-text-muted)" }}>
            This device
          </h2>
          <div className="rounded-[var(--ds-radius-md)] px-4 py-1.5" style={{ background: "var(--ds-surface)" }}>
            {status && device && server ? (
              <div className="divide-y" style={{ borderColor: "var(--ds-border)" }}>
                <StatusRow label="Notifications" value={device.value} tone={device.tone} help={device.help} />
                <StatusRow label="Practice reminder" value={server.value} tone={server.tone} help={server.help} />
              </div>
            ) : (
              <p className="py-3 text-[0.85rem]" style={{ color: "var(--ds-text-secondary)" }}>
                Checking this device…
              </p>
            )}
            <div className="pb-3 pt-1.5">
              <button
                type="button"
                onClick={runTest}
                disabled={!canTest || busy === "test"}
                className="ds-tap min-h-11 w-full rounded-full border px-4 text-sm font-semibold disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ds-accent)]"
                style={{ borderColor: "var(--ds-border)" }}
              >
                {busy === "test" ? "Sending…" : status?.support === "ok" && status.permission === "default" ? "Allow and send a test notification" : "Send a test notification"}
              </button>
            </div>
          </div>
          <p role="status" aria-live="polite" className="min-h-[1.2em] px-1 text-[0.8rem]" style={{ color: notice && !notice.ok ? "var(--ds-error)" : "var(--ds-text-secondary)" }}>
            {notice?.text ?? ""}
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="px-1 text-[0.75rem] font-semibold uppercase tracking-[0.06em]" style={{ color: "var(--ds-text-muted)" }}>
            Practice reminder
          </h2>
          <div className="rounded-[var(--ds-radius-md)] px-4 py-1" style={{ background: "var(--ds-surface)" }}>
            <div className="flex items-center gap-3 py-3">
              <span className="min-w-0 flex-1">
                <span className="block text-[0.9rem] font-medium">Daily reminder</span>
                <span className="block text-[0.76rem]" style={{ color: "var(--ds-text-secondary)" }}>
                  {pathName ? `For your ${pathName} path.` : "Help continue a chosen practice."}
                </span>
              </span>
              <ToggleSwitch checked={preferences.categories.practice} onChange={togglePractice} label="Practice reminders" disabled={busy === "practice"} />
            </div>

            {enrollment ? (
              <>
                <div className="flex items-center gap-3 border-t py-3" style={{ borderColor: "var(--ds-border)" }}>
                  <label htmlFor="reminder-time" className="min-w-0 flex-1 text-[0.9rem] font-medium">
                    Time
                  </label>
                  <input
                    id="reminder-time"
                    type="time"
                    value={time}
                    onChange={(event) => setTime(event.target.value)}
                    className="min-h-11 rounded-[var(--ds-radius-sm)] border px-3 text-sm"
                    style={{ borderColor: "var(--ds-border)", background: "var(--ds-bg)" }}
                  />
                  <button
                    type="button"
                    onClick={saveTime}
                    disabled={busy === "time" || !time || time === enrollment.reminderTime}
                    className="ds-tap min-h-11 rounded-full px-4 text-sm font-semibold disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ds-accent)]"
                    style={{ background: "var(--ds-accent)", color: "var(--ds-accent-on)" }}
                  >
                    {busy === "time" ? "Saving…" : "Save"}
                  </button>
                </div>
                <div className="flex items-center gap-3 border-t py-3" style={{ borderColor: "var(--ds-border)" }}>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[0.9rem] font-medium">Show details on the lock screen</span>
                    <span className="block text-[0.76rem]" style={{ color: "var(--ds-text-secondary)" }}>
                      {details
                        ? "Reminders name your path and ask about the day's task."
                        : "Reminders just say “A few quiet minutes are ready for you”, so nobody else learns what you're working on."}
                    </span>
                  </span>
                  <ToggleSwitch checked={details} onChange={toggleDetails} label="Show details on the lock screen" disabled={busy === "details"} />
                </div>
              </>
            ) : (
              <p className="border-t py-3 text-[0.8rem]" style={{ borderColor: "var(--ds-border)", color: "var(--ds-text-secondary)" }}>
                You pick a reminder time when you start a{" "}
                <Link href="/practice" className="underline">
                  Practice path
                </Link>
                .
              </p>
            )}
          </div>
        </section>

        <section className="space-y-2">
          <h2 className="px-1 text-[0.75rem] font-semibold uppercase tracking-[0.06em]" style={{ color: "var(--ds-text-muted)" }}>
            Coming later
          </h2>
          <div className="rounded-[var(--ds-radius-md)] px-4 py-2" style={{ background: "var(--ds-surface)" }}>
            {laterCategories.map((category) => (
              <div key={category.id} className="py-2">
                <span className="block text-[0.85rem] font-medium" style={{ color: "var(--ds-text-secondary)" }}>
                  {category.label}
                </span>
                <span className="block text-[0.76rem]" style={{ color: "var(--ds-text-muted)" }}>
                  {category.description}
                </span>
              </div>
            ))}
            <p className="pb-1 pt-1 text-[0.74rem]" style={{ color: "var(--ds-text-muted)" }}>
              These aren&apos;t sent yet. When they are, you&apos;ll switch each one on here.
            </p>
          </div>
        </section>
      </div>
    </PauseShell>
  );
}
