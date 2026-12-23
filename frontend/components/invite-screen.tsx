"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { PassState } from "@inner-pause/shared";

import { HarmonyFormVisual } from "@/components/harmony-form-visual";
import { getAccount } from "@/lib/account-store";
import { apiFetch } from "@/lib/api";
import { setServerPass } from "@/lib/entitlements";
import { haptic } from "@/lib/haptics";
import { rememberSource } from "@/lib/install-prompt";
import { upsertProfile } from "@/lib/mvp-storage";

// /invite/<CODE> (backend/src/invite-store.ts): a set number of people get
// full access for a few days. Signed out: what the invite gives, then an
// account, which comes back here. Signed in: the place is taken straight
// away. Full, ended or already used: the normal free trial, said plainly.

type LinkStatus = "open" | "full" | "ended" | "unknown";
type ClaimStatus = "claimed" | "has-pass" | "already-used" | "full" | "ended" | "unknown";
type View =
  | { kind: "loading" }
  | { kind: "link"; status: LinkStatus; days: number }
  | { kind: "claimed"; until: string; days: number }
  | { kind: "not-claimed"; status: Exclude<ClaimStatus, "claimed"> }
  | { kind: "error"; message: string };

const dateLabel = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });

export function InviteScreen() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const code = String(params.code ?? "").toUpperCase();
  const [view, setView] = useState<View>({ kind: "loading" });
  const [signedIn, setSignedIn] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // Like the landing page's "Explore the app": into the app, no Entry screen.
    rememberSource(window.location.search);
    upsertProfile({ onboardingCompleted: true });
    const account = getAccount();
    setSignedIn(Boolean(account));
    void (async () => {
      try {
        const response = await apiFetch(`/api/invites/${encodeURIComponent(code)}`, { cache: "no-store" });
        const link = (await response.json()) as { status: LinkStatus; days: number | null };
        if (!account || link.status !== "open") {
          setView({ kind: "link", status: link.status, days: link.days ?? 7 });
          return;
        }
        // Signed in and there's a place: take it.
        const claim = await apiFetch("/api/invites/claim", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code }),
        });
        if (claim.status === 401) {
          setSignedIn(false);
          setView({ kind: "link", status: link.status, days: link.days ?? 7 });
          return;
        }
        const result = (await claim.json()) as { status: ClaimStatus; until?: string; days?: number; pass?: PassState | null };
        if (result.pass) setServerPass(result.pass);
        if (result.status === "claimed" && result.until) {
          haptic("success");
          setView({ kind: "claimed", until: result.until, days: result.days ?? link.days ?? 7 });
        } else if (result.status !== "claimed") setView({ kind: "not-claimed", status: result.status });
      } catch {
        setView({ kind: "error", message: "We couldn't open this invite. Check your connection and try the link again." });
      }
    })();
  }, [code]);

  const back = encodeURIComponent(`/invite/${code}`);

  return (
    <main className="grid min-h-dvh place-items-center px-5 py-10" style={{ background: "#1d1b4c", color: "#f8fafc", fontFamily: "var(--ds-font-sans)" }}>
      <div className="w-full max-w-[24rem] text-center">
        <HarmonyFormVisual playing={view.kind === "claimed"} dark className="mx-auto w-[min(40vw,9rem)]" />

        {view.kind === "loading" ? (
          <p className="mt-6 text-[0.95rem]" style={{ color: "#c4b5fd" }} role="status">
            Opening your invite…
          </p>
        ) : null}

        {view.kind === "link" && view.status === "open" ? (
          <>
            <p className="ds-label mt-6 uppercase" style={{ color: "#c4b5fd" }}>
              You&rsquo;re invited
            </p>
            <h1 className="ds-display mt-2 text-[1.9rem] leading-tight">{view.days} days of Inner Pause, free</h1>
            <p className="mt-3 text-[0.98rem] leading-6" style={{ color: "#dcd6ff" }}>
              Every Pause, Moments, Practice and your journal are open for {view.days} days. No payment details needed.
            </p>
            {signedIn ? null : (
              <div className="mt-7 grid gap-2.5">
                <Link href={`/auth?mode=signup&redirectTo=${back}`} className="ds-tap grid min-h-12 place-items-center rounded-full text-[1rem] font-semibold" style={{ background: "#f8fafc", color: "#1d1b4c" }}>
                  Create my account
                </Link>
                <Link href={`/auth?mode=login&redirectTo=${back}`} className="ds-tap grid min-h-11 place-items-center rounded-full text-[0.95rem] font-semibold" style={{ color: "#c4b5fd" }}>
                  I already have an account
                </Link>
              </div>
            )}
            <p className="mt-5 text-[0.8rem] leading-5" style={{ color: "#a8a3d1" }}>
              After that you still have everything you saved, and the Pass at 50% off.
            </p>
          </>
        ) : null}

        {view.kind === "link" && view.status !== "open" ? <NotThisTime status={view.status} /> : null}
        {view.kind === "not-claimed" ? <NotThisTime status={view.status} /> : null}

        {view.kind === "claimed" ? (
          <>
            <p className="ds-label mt-6 uppercase" style={{ color: "#c4b5fd" }}>
              You&rsquo;re in
            </p>
            <h1 className="ds-display mt-2 text-[1.9rem] leading-tight">Everything is open for {view.days} days</h1>
            <p className="mt-3 text-[0.98rem] leading-6" style={{ color: "#dcd6ff" }}>
              Until {dateLabel(view.until)}. Put on headphones, pick how you feel and press play.
            </p>
            <button
              type="button"
              onClick={() => router.replace("/")}
              className="ds-tap mt-7 grid min-h-12 w-full place-items-center rounded-full text-[1rem] font-semibold"
              style={{ background: "#f8fafc", color: "#1d1b4c" }}
            >
              Start my first Pause
            </button>
          </>
        ) : null}

        {view.kind === "error" ? (
          <p className="mt-6 text-[0.95rem] leading-6" style={{ color: "#dcd6ff" }} role="alert">
            {view.message}
          </p>
        ) : null}
      </div>
    </main>
  );
}

const NOT_THIS_TIME: Record<Exclude<ClaimStatus, "claimed">, { title: string; body: string }> = {
  full: { title: "This invite is full", body: "All the places are taken. You can still try Inner Pause: try a 5-minute Calm Pause now, then sign up for 2 more free." },
  ended: { title: "This invite has ended", body: "You can still try Inner Pause: try a 5-minute Calm Pause now, then sign up for 2 more free." },
  unknown: { title: "This invite link isn't right", body: "Check the link you were sent. You can still try Inner Pause: try a 5-minute Calm Pause now, then sign up for 2 more free." },
  "already-used": { title: "You've already used an invite", body: "Each account can use one invite. Everything you saved is still here." },
  "has-pass": { title: "You already have the Pass", body: "Everything is already open for you, so you do not need this invite. You can send it to someone else." },
};

function NotThisTime({ status }: { status: Exclude<ClaimStatus, "claimed"> }) {
  const copy = NOT_THIS_TIME[status];
  return (
    <>
      <h1 className="ds-display mt-6 text-[1.7rem] leading-tight">{copy.title}</h1>
      <p className="mt-3 text-[0.98rem] leading-6" style={{ color: "#dcd6ff" }}>
        {copy.body}
      </p>
      <Link href="/start" className="ds-tap mt-7 grid min-h-12 place-items-center rounded-full text-[1rem] font-semibold" style={{ background: "#f8fafc", color: "#1d1b4c" }}>
        Open Inner Pause
      </Link>
    </>
  );
}
