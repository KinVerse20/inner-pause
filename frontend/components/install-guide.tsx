"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

import { track } from "@/lib/analytics";
import { getAccount } from "@/lib/account-store";
import { createHandoffUrl } from "@/lib/auth-client";
import { haptic } from "@/lib/haptics";
import {
  canPromptInstall,
  inAppBrowser,
  installMethod,
  justInstalled,
  openInChromeUrl,
  installPlatform,
  promptInstall,
  subscribeInstall,
  type InstallMethod,
} from "@/lib/install-prompt";

// How to put Inner Pause on this phone's home screen, for the browser it's
// open in (lib/install-prompt.ts installMethod): the browser's own Install
// button where there is one (Android, desktop Chrome and Edge); the Share
// steps on iPhone, where Apple allows no button; and inside Instagram, the
// way out to Chrome or Safari first, carrying the sign in along (a one-time
// link, lib/auth-client.ts createHandoffUrl) so nobody has to sign in again.

export function InstallGuide({ from, path = "/" }: { from: string; path?: string }) {
  const [method, setMethod] = useState<InstallMethod | null>(null);
  const canPrompt = useSyncExternalStore(subscribeInstall, canPromptInstall, () => false);
  const installed = useSyncExternalStore(subscribeInstall, justInstalled, () => false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Read once here (the browser), and again when the install prompt arrives.
    const read = () => setMethod(installMethod());
    read();
    return subscribeInstall(read);
  }, []);

  useEffect(() => {
    if (method && method !== "installed") track("install_prompt_shown", { from, method });
  }, [method, from]);

  useEffect(() => {
    if (installed) track("install_completed", { from });
  }, [installed, from]);

  if (!method) return null;

  if (installed || method === "installed") {
    return (
      <div className="ds-card px-5 py-4 text-center" role="status">
        <p className="font-semibold">{method === "installed" ? "You're using the app" : "Installed"}</p>
        <p className="mt-1 text-[0.9rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
          {method === "installed" ? "Inner Pause is on your home screen." : "Open Inner Pause from your home screen."}
        </p>
      </div>
    );
  }

  if (canPrompt || method === "prompt") {
    return (
      <button
        type="button"
        disabled={busy}
        className="ds-filled ds-tap w-full"
        onClick={async () => {
          haptic("tap");
          track("install_clicked", { from, method: "prompt" });
          setBusy(true);
          try {
            if (await promptInstall()) haptic("success");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Installing" : "Install Inner Pause"}
      </button>
    );
  }

  if (method === "in-app") return <OpenInBrowser from={from} path={path} />;
  if (method === "ios-safari") return <IosSteps where="Safari’s toolbar" />;
  if (method === "ios-other") return <IosSteps where="the address bar" />;
  if (method === "ios-open-safari") {
    return (
      <Card>
        This browser can&rsquo;t add Inner Pause to your Home Screen. Open <strong style={{ color: "var(--ds-text)" }}>theinnerpause.com</strong> in{" "}
        <strong style={{ color: "var(--ds-text)" }}>Safari</strong>, then tap Share and <strong style={{ color: "var(--ds-text)" }}>Add to Home Screen</strong>.
      </Card>
    );
  }
  if (method === "android-menu") {
    return (
      <Card>
        Open your browser&rsquo;s menu <span aria-hidden="true">⋮</span> and choose <strong style={{ color: "var(--ds-text)" }}>Install app</strong> or{" "}
        <strong style={{ color: "var(--ds-text)" }}>Add to Home screen</strong>.
      </Card>
    );
  }
  return <Card>Inner Pause is made for your phone. Open theinnerpause.com on it to add it to your home screen.</Card>;
}

// Inside Instagram (or Facebook): installing needs a real browser. Android
// can jump straight to Chrome; iPhone needs Instagram's ••• menu. Either
// way the link carries a one-time sign in when there's an account.
function OpenInBrowser({ from, path }: { from: string; path: string }) {
  const android = installPlatform() === "android";
  const app = inAppBrowser() === "facebook" ? "Facebook" : "Instagram";
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  const link = async () => {
    const plain = `${window.location.origin}${path}`;
    if (!getAccount()) return plain;
    return (await createHandoffUrl(path)) ?? plain;
  };

  if (android) {
    return (
      <div className="space-y-2">
        <button
          type="button"
          disabled={busy}
          className="ds-filled ds-tap w-full"
          onClick={async () => {
            haptic("tap");
            track("install_clicked", { from, method: "in-app-android" });
            setBusy(true);
            window.location.href = openInChromeUrl(await link());
            setBusy(false);
          }}
        >
          {busy ? "Opening" : "Open in Chrome to install"}
        </button>
        <p className="text-center text-[0.8rem] leading-5" style={{ color: "var(--ds-text-muted)" }}>
          {app}&rsquo;s browser can&rsquo;t add apps to your home screen. You&rsquo;ll stay signed in.
        </p>
      </div>
    );
  }

  return (
    <ol className="ds-card space-y-3 px-5 py-4 text-[0.9rem] leading-6" aria-label={`Open Inner Pause in Safari from ${app}`}>
      <li className="flex items-center gap-3">
        <StepNumber n={1} />
        <span>
          Tap <strong>•••</strong> at the top right of {app}
        </span>
      </li>
      <li className="flex items-center gap-3">
        <StepNumber n={2} />
        <span>
          Choose <strong>Open in external browser</strong>
        </span>
      </li>
      <li className="flex items-center gap-3">
        <StepNumber n={3} />
        <span>
          In Safari, tap Share, then <strong>Add to Home Screen</strong>
        </span>
      </li>
      <li className="pt-1">
        <button
          type="button"
          disabled={busy}
          className="ds-tap min-h-11 w-full rounded-full text-[0.9rem] font-semibold"
          style={{ color: "var(--ds-accent)", border: "1px solid var(--ds-border)" }}
          onClick={async () => {
            haptic("tap");
            track("install_clicked", { from, method: "in-app-ios" });
            setBusy(true);
            const url = await link();
            // The ••• menu opens the page as it is now: put the one-time sign in into it.
            const next = new URL(url);
            window.history.replaceState(null, "", `${window.location.pathname}${next.search}`);
            try {
              await navigator.clipboard.writeText(url);
              setCopied(true);
            } catch {
              setCopied(false);
            }
            setBusy(false);
          }}
        >
          {copied ? "Link copied: paste it in Safari if you like" : "Keep me signed in when I switch"}
        </button>
      </li>
    </ol>
  );
}

function IosSteps({ where }: { where: string }) {
  return (
    <ol className="ds-card space-y-3 px-5 py-4 text-[0.9rem] leading-6" aria-label="Add Inner Pause to your Home Screen">
      <li className="flex items-center gap-3">
        <StepNumber n={1} />
        <span>
          Tap <ShareIcon /> <strong>Share</strong> in {where}
        </span>
      </li>
      <li className="flex items-center gap-3">
        <StepNumber n={2} />
        <span>
          Scroll down and choose <strong>Add to Home Screen</strong>
        </span>
      </li>
      <li className="flex items-center gap-3">
        <StepNumber n={3} />
        <span>Open Inner Pause from your Home Screen</span>
      </li>
    </ol>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="ds-card px-5 py-4 text-[0.9rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
      {children}
    </div>
  );
}

function StepNumber({ n }: { n: number }) {
  return (
    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-[0.8rem] font-semibold" style={{ background: "var(--ds-accent-soft)", color: "var(--ds-accent)" }} aria-hidden="true">
      {n}
    </span>
  );
}

/** Safari's Share symbol, so the steps look like what's on screen (also on /welcome). */
export function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" className="mx-0.5 inline h-[1.15em] w-[1.15em] -translate-y-px align-middle" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ color: "var(--ds-accent)" }}>
      <path d="M12 3v12" />
      <path d="m8 7 4-4 4 4" />
      <path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
    </svg>
  );
}
