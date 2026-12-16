"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { HarmonyFormVisual } from "@/components/harmony-form-visual";
import { IconChevronRight } from "@/components/pause-icons";
import { applyServerAccount, clearAccount } from "@/lib/account-store";
import { confirmEmailCode, getCurrentUser, logout, sendEmailCode } from "@/lib/auth-client";
import { track } from "@/lib/analytics";
import { haptic } from "@/lib/haptics";
import { clearMvpAuthenticatedUser } from "@/lib/mvp-storage";

// The code from the email (backend/src/email-verification.ts), between sign
// up and the free Pause. The code was sent at sign up; Send again waits 30
// seconds between codes. One box, read as digits only, that phones can fill
// from the email itself (autocomplete="one-time-code").

const CODE_LENGTH = 6;
const RESEND_SECONDS = 30;

export function VerifyEmail({ redirectTo, onStartAgain }: { redirectTo: string; onStartAgain: () => void }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [wait, setWait] = useState(RESEND_SECONDS);
  const fieldRef = useRef<HTMLInputElement>(null);

  // Who this is for; already confirmed (or signed out) goes on.
  useEffect(() => {
    let active = true;
    void getCurrentUser()
      .then((user) => {
        if (!active) return;
        if (!user) {
          router.replace(`/auth?mode=login&redirectTo=${encodeURIComponent(redirectTo)}`);
          return;
        }
        if (user.emailVerified !== false) {
          router.replace(redirectTo);
          return;
        }
        setEmail(user.email);
      })
      .catch(() => undefined);
    fieldRef.current?.focus();
    return () => {
      active = false;
    };
  }, [redirectTo, router]);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = window.setTimeout(() => setWait((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  const confirm = async (value = code) => {
    const digits = value.replace(/\D/g, "");
    if (digits.length !== CODE_LENGTH || busy) return;
    setBusy(true);
    setError("");
    const result = await confirmEmailCode(digits);
    setBusy(false);
    if ("error" in result) {
      haptic("tap");
      setError(result.error);
      return;
    }
    haptic("success");
    track("email_verified");
    applyServerAccount(result.user);
    router.replace(redirectTo);
    router.refresh();
  };

  const resend = async () => {
    if (wait > 0 || busy) return;
    haptic("tap");
    setError("");
    setStatus("");
    const result = await sendEmailCode();
    if (!result.ok) {
      setError(result.error);
      if (result.retryInSeconds) setWait(result.retryInSeconds);
      return;
    }
    if (result.verified) {
      router.replace(redirectTo);
      return;
    }
    setCode("");
    setStatus("A new code is on its way. The old one no longer works.");
    setWait(RESEND_SECONDS);
    fieldRef.current?.focus();
  };

  const startAgain = async () => {
    haptic("tap");
    await logout().catch(() => undefined);
    clearAccount();
    clearMvpAuthenticatedUser();
    onStartAgain();
  };

  return (
    <div
      className="relative min-h-dvh overflow-hidden"
      style={{ background: "radial-gradient(90% 45% at 50% 18%, var(--ds-accent-soft) 0%, var(--ds-bg) 70%)", color: "var(--ds-text)", fontFamily: "var(--ds-font-sans)" }}
    >
      <div className="relative mx-auto flex min-h-dvh w-full max-w-[30rem] flex-col px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-[calc(1rem+env(safe-area-inset-top))]">
        <header className="flex items-center justify-between">
          <Link href="/" aria-label="Back to Home" className="ds-icon-btn ds-tap" style={{ color: "var(--ds-text)" }}>
            <IconChevronRight className="h-5 w-5" style={{ transform: "scaleX(-1)" }} />
          </Link>
        </header>

        <div className="mt-4 grid justify-items-center text-center">
          <HarmonyFormVisual playing className="ds-only-light w-24" />
          <HarmonyFormVisual playing dark className="ds-only-dark w-24" />
          <h1 className="ds-display mt-5 text-[2rem]">Check your email</h1>
          <p className="mt-2 max-w-[22rem] text-[0.95rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
            We sent a {CODE_LENGTH}-digit code to {email ? <strong style={{ color: "var(--ds-text)" }}>{email}</strong> : "your email"}. Enter it to start your free Pauses.
          </p>
        </div>

        <form
          className="mt-8 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void confirm();
          }}
        >
          <label className="block">
            <span className="ds-label" style={{ color: "var(--ds-text-secondary)" }}>
              Code
            </span>
            <input
              ref={fieldRef}
              value={code}
              onChange={(event) => {
                const next = event.target.value.replace(/\D/g, "").slice(0, CODE_LENGTH);
                setCode(next);
                setError("");
                if (next.length === CODE_LENGTH) void confirm(next);
              }}
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={CODE_LENGTH}
              aria-label="Code from the email"
              aria-invalid={Boolean(error)}
              placeholder="000000"
              className="mt-1.5 w-full rounded-[var(--ds-radius-md)] px-4 py-3 text-center text-[1.6rem] font-semibold tracking-[0.5em] outline-none focus-visible:ring-2 focus-visible:ring-[var(--ds-accent)]"
              style={{ background: "var(--ds-surface)", color: "var(--ds-text)", boxShadow: "inset 0 0 0 1px var(--ds-border)" }}
            />
          </label>
          {error ? (
            <p role="alert" className="text-[0.9rem]" style={{ color: "var(--ds-danger, #b42318)" }}>
              {error}
            </p>
          ) : status ? (
            <p role="status" className="text-[0.9rem]" style={{ color: "var(--ds-text-secondary)" }}>
              {status}
            </p>
          ) : null}
          <button
            type="submit"
            disabled={busy || code.length !== CODE_LENGTH}
            className="ds-tap min-h-12 w-full rounded-full text-[1rem] font-semibold disabled:opacity-50"
            style={{ background: "var(--ds-accent)", color: "var(--ds-accent-on)" }}
          >
            {busy ? "Checking" : "Confirm and continue"}
          </button>
        </form>

        <div className="mt-5 grid justify-items-center gap-1 text-[0.9rem]" style={{ color: "var(--ds-text-secondary)" }}>
          <p>Can&rsquo;t find it? Check spam or promotions.</p>
          <button type="button" onClick={() => void resend()} disabled={wait > 0} className="ds-tap min-h-11 font-semibold disabled:opacity-60" style={{ color: "var(--ds-accent)" }}>
            {wait > 0 ? `Send a new code in ${wait}s` : "Send a new code"}
          </button>
          <button type="button" onClick={() => void startAgain()} className="ds-tap min-h-11 underline underline-offset-4">
            Use a different email
          </button>
        </div>
      </div>
    </div>
  );
}
