"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { ToggleSwitch } from "@/components/toggle-switch";
import {
  clearOfflineSounds,
  downloadForOffline,
  getOfflineDownload,
  getServerOfflineDownload,
  offlineDownloadSize,
  subscribeOfflineDownload,
} from "@/lib/offline-audio";
import { getPreferences, subscribePreferences, updatePreferences, type PreferencesState } from "@/lib/preferences-store";
import { UNDERTONE_LEVELS, type UndertoneLevel } from "@/lib/sound-library";

// Saving every sound for offline use (lib/offline-audio.ts). It's large, so
// the size is shown and asked about first, never started on its own.

const labelOf = (level: UndertoneLevel) => UNDERTONE_LEVELS.find((item) => item.id === level)?.label ?? "Balanced";

const useOfflineDownload = () => useSyncExternalStore(subscribeOfflineDownload, getOfflineDownload, getServerOfflineDownload);

/** The preferences as stored, after mount (they live on the device). */
function useStoredPreferences() {
  const [preferences, setPreferences] = useState<PreferencesState | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPreferences(getPreferences());
    return subscribePreferences(() => setPreferences(getPreferences()));
  }, []);
  return preferences;
}

/** How much is left to fetch for a strength: undefined while working it out, null when nothing is. */
function useDownloadSize(strength: UndertoneLevel | null, again: unknown) {
  const [size, setSize] = useState<{ strength: UndertoneLevel; text: string | null } | null>(null);
  useEffect(() => {
    if (!strength) return;
    let current = true;
    offlineDownloadSize(strength)
      .then((text) => current && setSize({ strength, text }))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [strength, again]);
  return size && size.strength === strength ? size.text : undefined;
}

function DownloadBar({ share, dark = false }: { share: number; dark?: boolean }) {
  const percent = Math.round(share * 100);
  return (
    <div className="space-y-1.5">
      <div
        role="progressbar"
        aria-label="Download progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2 w-full overflow-hidden rounded-full"
        style={{ background: dark ? "rgba(248,250,252,0.14)" : "var(--ds-accent-soft)" }}
      >
        <span className="block h-full rounded-full" style={{ width: `${Math.max(2, percent)}%`, background: dark ? "#C4B5FD" : "var(--ds-accent)" }} />
      </div>
      <p className="text-[0.8rem]" style={{ color: dark ? "var(--ds-on-navy-muted)" : "var(--ds-text-secondary)" }}>
        Downloading {percent}%. Keep the app open until it is done.
      </p>
    </div>
  );
}

const CAPTION = "text-[0.8rem] leading-5";

/** You → Preferences → Offline. */
export function OfflineSetting() {
  const preferences = useStoredPreferences();
  const download = useOfflineDownload();
  const [asking, setAsking] = useState(false);
  const strength = preferences?.undertone ?? null;
  const size = useDownloadSize(strength, download.status);

  const enabled = Boolean(preferences?.offlineEnabled);
  const saved = preferences?.offlineTone;
  const busy = download.status === "downloading";
  // Switched on, but not everything is here yet (stopped halfway, or switched on in an older version).
  const unfinished = enabled && !saved && !busy;

  // The question opens below the switch, at the foot of the page: bring it into view above the bar.
  const questionRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (asking) questionRef.current?.scrollIntoView({ block: "center" });
  }, [asking]);

  const start = () => {
    if (!strength) return;
    setAsking(false);
    void downloadForOffline(strength);
  };

  return (
    <div className="rounded-[var(--ds-radius-md)] px-4 py-1" style={{ background: "var(--ds-surface)" }}>
      <div className="flex items-center gap-3 py-3">
        <span className="min-w-0 flex-1">
          <span className="block text-[0.9rem] font-medium">Use Pauses offline</span>
          <span className="block text-[0.76rem]" style={{ color: "var(--ds-text-secondary)" }}>
            Saves all the sounds in the app, so every Pause plays without internet
          </span>
        </span>
        <ToggleSwitch
          checked={enabled || asking}
          label="Use Pauses offline"
          onChange={(value) => {
            if (value) setAsking(true);
            else {
              setAsking(false);
              if (enabled) void clearOfflineSounds();
            }
          }}
        />
      </div>

      {busy ? (
        <div className="pb-3.5">
          <DownloadBar share={download.share} />
        </div>
      ) : asking || unfinished ? (
        <div ref={questionRef} className="space-y-3 pb-4">
          {download.status === "failed" ? (
            <p role="alert" className={CAPTION} style={{ color: "var(--ds-error)" }}>
              {download.message}
            </p>
          ) : (
            <p className={CAPTION} style={{ color: "var(--ds-text-secondary)" }}>
              {size === undefined ? "Checking the size." : `${size ?? "A small"} download. Please use Wi-Fi, and keep the app open until it is done.`}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={start} disabled={size === undefined} className="ds-filled !min-h-11 !px-5">
              {download.status === "failed" ? "Try again" : unfinished ? "Finish download" : "Download"}
            </button>
            <button
              type="button"
              onClick={() => {
                setAsking(false);
                if (enabled) void clearOfflineSounds();
              }}
              className="ds-tap min-h-11 rounded-full px-4 text-sm font-medium"
              style={{ color: "var(--ds-text-secondary)" }}
            >
              {unfinished ? "Turn off" : "Not now"}
            </button>
          </div>
        </div>
      ) : enabled && saved ? (
        <div className="space-y-3 pb-3.5">
          <p role="status" className={CAPTION} style={{ color: "var(--ds-text-secondary)" }}>
            Ready. All sounds are saved at {labelOf(saved)} strength. They stay inside the app. Turn this off to free the space.
          </p>
          <OfflineStrengthPrompt />
        </div>
      ) : null}
    </div>
  );
}

/**
 * The strength was changed after the sounds were saved: offer to save the
 * new one in place of the old. "No" keeps the old one for offline, and
 * doesn't ask about this strength again.
 */
export function OfflineStrengthPrompt({ dark = false }: { dark?: boolean }) {
  const preferences = useStoredPreferences();
  const download = useOfflineDownload();
  const saved = preferences?.offlineEnabled ? preferences.offlineTone : undefined;
  const wanted = preferences?.undertone;
  const changed = Boolean(saved && wanted && saved !== wanted && preferences?.offlineToneDeclined !== wanted);
  const size = useDownloadSize(changed ? wanted! : null, download.status);
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const read = () => setOnline(navigator.onLine);
    read();
    window.addEventListener("online", read);
    window.addEventListener("offline", read);
    return () => {
      window.removeEventListener("online", read);
      window.removeEventListener("offline", read);
    };
  }, []);

  if (!saved || !wanted) return null;
  const muted = dark ? "var(--ds-on-navy-muted)" : "var(--ds-text-secondary)";
  if (dark && download.status === "downloading") return <DownloadBar share={download.share} dark />;
  if (!changed || download.status === "downloading") return null;
  if (!online) {
    return (
      <p className={CAPTION} style={{ color: muted }}>
        You are offline, so you will hear {labelOf(saved)}, the strength you saved.
      </p>
    );
  }
  return (
    <div className="space-y-2.5 rounded-[var(--ds-radius-md)] px-4 py-3" style={{ background: dark ? "rgba(248,250,252,0.06)" : "var(--ds-accent-soft)" }}>
      <p className="text-[0.88rem] font-medium leading-5">Save {labelOf(wanted)} for offline too?</p>
      <p className={CAPTION} style={{ color: download.status === "failed" ? (dark ? "#F2B8B0" : "var(--ds-error)") : muted }}>
        {download.status === "failed" ? download.message : `${size ?? "A small"} download. Please use Wi-Fi. It replaces ${labelOf(saved)}.`}
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => void downloadForOffline(wanted)}
          className="ds-tap min-h-11 rounded-full px-5 text-sm font-semibold"
          style={dark ? { background: "#C4B5FD", color: "#1D1B4C" } : { background: "var(--ds-accent)", color: "var(--ds-accent-on)" }}
        >
          {download.status === "failed" ? "Try again" : "Save"}
        </button>
        <button
          type="button"
          onClick={() => updatePreferences({ offlineToneDeclined: wanted })}
          className="ds-tap min-h-11 rounded-full px-4 text-sm font-medium"
          style={{ color: muted }}
        >
          No, keep {labelOf(saved)}
        </button>
      </div>
    </div>
  );
}
