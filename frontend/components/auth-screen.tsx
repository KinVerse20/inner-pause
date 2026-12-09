"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { IconApple, IconChevronRight, IconGoogle, IconMail } from "@/components/pause-icons";
import { HarmonyFormVisual } from "@/components/harmony-form-visual";
import { Reveal } from "@/components/reveal";
import { applyServerAccount } from "@/lib/account-store";
import { login, requestPasswordReset, signup } from "@/lib/auth-client";
import { syncJournalNow } from "@/lib/journal-sync";
import { connectPendingReminder } from "@/lib/programme-notifications";
import { setMvpAuthenticatedUser, upsertProfile } from "@/lib/mvp-storage";
import { track } from "@/lib/analytics";

// Flip on once Apple/Google sign-in is wired to the backend.
const SOCIAL_SIGN_IN_ENABLED = false;

export function AuthScreen() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Same-site paths only: "//host" and "/\host" would leave the app (an
  // open redirect after sign-in).
  const requested = searchParams.get("redirectTo") ?? "";
  const redirectTo = requested.startsWith("/") && !requested.startsWith("//") && !requested.startsWith("/\\") ? requested : "/";
  const routeMessage = searchParams.get("message");
  // Entry's "I have an account" opens straight on sign-in.
  const [mode, setMode] = useState<"login" | "signup" | "forgot">(searchParams.get("mode") === "login" ? "login" : "signup");
  const [showEmail, setShowEmail] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // Optional (founder, 9 Dec): a mobile number, and a tick for tips on WhatsApp.
  const [phone, setPhone] = useState("");
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState(routeMessage ?? "");
  const [error, setError] = useState("");

  const rememberUser = (user: { id: string; email: string; fullName: string }) => {
    setMvpAuthenticatedUser(user.id);
    // Signed in means past Entry too, so Home doesn't send them back to it.
    upsertProfile({ fullName: user.fullName, email: user.email, onboardingCompleted: true });
    applyServerAccount(user);
    // A Practice reminder chosen while signed out connects now.
    void connectPendingReminder();
    void syncJournalNow();
  };

  const submit = async () => {
    setError("");
    setStatus("");

    if (!email) {
      setError("Email is required.");
      return;
    }

    setLoading(true);
    try {
      if (mode === "forgot") {
        await requestPasswordReset(email);
        setStatus("If an account exists for that email, we've sent it a link to choose a new password. The link works for 1 hour.");
        return;
      }

      if (!password) {
        setError("Password is required.");
        return;
      }

      if (mode === "signup") {
        const user = await signup({ email, password, fullName: name, phone: phone.trim(), whatsappOptIn: Boolean(phone.trim()) && whatsappOptIn });
        track("sign_up", { with_phone: Boolean(phone.trim()) });
        rememberUser(user);
        router.replace(redirectTo ?? "/");
        router.refresh();
        return;
      }

      const user = await login({ email, password });
      rememberUser(user);
      router.replace(redirectTo ?? "/");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Authentication failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const showProviderNotice = (provider: string) => {
    window.alert(`${provider} sign-in is not connected yet. Use email and password.`);
  };

  const headline = mode === "forgot" ? "Reset password" : mode === "login" ? "Welcome back" : "Create your account";
  const subhead =
    mode === "forgot"
      ? "We’ll send a reset link if that email is on file."
      : "Start your journey with Inner Pause.";

  return (
    <div
      className="relative min-h-dvh overflow-hidden"
      style={{
        // The same soft wash as Entry, so signing in feels like the same place.
        background: "radial-gradient(90% 45% at 50% 18%, var(--ds-accent-soft) 0%, var(--ds-bg) 70%)",
        color: "var(--ds-text)",
        fontFamily: "var(--ds-font-sans)",
      }}
    >

      <div className="relative mx-auto flex min-h-dvh w-full max-w-[30rem] flex-col px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-[calc(1rem+env(safe-area-inset-top))]">
        <header className="flex items-center justify-between">
          <Link
            href="/"
            aria-label="Back to Home"
            className="ds-icon-btn ds-tap focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ds-accent)]"
            style={{ color: "var(--ds-text)" }}
          >
            <IconChevronRight className="h-5 w-5" style={{ transform: "scaleX(-1)" }} />
          </Link>
        </header>

        <Reveal className="mt-4 grid justify-items-center text-center">
          <HarmonyFormVisual playing className="ds-only-light w-24" />
          <HarmonyFormVisual playing dark className="ds-only-dark w-24" />
          <h1 className="ds-display mt-5 text-[2rem] sm:text-[2.25rem]">{headline}</h1>
          <p className="mt-2 text-[0.95rem]" style={{ color: "var(--ds-text-secondary)" }}>
            {subhead}
          </p>
        </Reveal>

        <Reveal className="mt-8 space-y-3" delay={0.1}>
          {/* Apple and Google appear once they are actually connected; a
              button that only says "not connected yet" is a dead end. */}
          {SOCIAL_SIGN_IN_ENABLED ? (
            <>
              <button type="button" onClick={() => showProviderNotice("Apple")} className="ds-outlined ds-tap w-full">
                <IconApple className="h-5 w-5" />
                Continue with Apple
              </button>
              <button type="button" onClick={() => showProviderNotice("Google")} className="ds-outlined ds-tap w-full">
                <IconGoogle className="h-5 w-5" />
                Continue with Google
              </button>
            </>
          ) : null}
          <button
            type="button"
            onClick={() => {
              setShowEmail(true);
              setMode(mode === "forgot" ? "signup" : mode);
            }}
            className="ds-outlined ds-tap w-full"
          >
            <IconMail className="h-5 w-5" />
            Continue with Email
          </button>
        </Reveal>

        {showEmail || mode === "forgot" ? (
          <form
            className="ds-card mt-6 space-y-3 p-4"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            {mode === "signup" ? (
              <label className="block">
                <span className="text-sm font-medium">Full name</span>
                <input value={name} onChange={(event) => setName(event.target.value)} className="ds-field mt-1.5" autoComplete="name" />
              </label>
            ) : null}
            <label className="block">
              <span className="text-sm font-medium">Email</span>
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="ds-field mt-1.5"
                autoComplete="email"
              />
            </label>
            {mode !== "forgot" ? (
              <label className="block">
                <span className="text-sm font-medium">Password</span>
                <input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="ds-field mt-1.5"
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                />
              </label>
            ) : null}
            {mode === "signup" ? (
              <>
                <label className="block">
                  <span className="text-sm font-medium">
                    Mobile number <span style={{ color: "var(--ds-text-muted)" }}>(optional)</span>
                  </span>
                  <input
                    type="tel"
                    inputMode="tel"
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    className="ds-field mt-1.5"
                    autoComplete="tel"
                    placeholder="98765 43210"
                    maxLength={20}
                  />
                </label>
                {phone.trim() ? (
                  <label className="flex items-start gap-2.5 text-sm leading-5">
                    <input
                      type="checkbox"
                      checked={whatsappOptIn}
                      onChange={(event) => setWhatsappOptIn(event.target.checked)}
                      className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--ds-accent)]"
                    />
                    <span style={{ color: "var(--ds-text-secondary)" }}>Send me tips and reminders on WhatsApp. You can stop them any time.</span>
                  </label>
                ) : null}
              </>
            ) : null}
            {status ? (
              <p className="rounded-[var(--ds-radius-md)] px-3 py-2 text-sm" style={{ background: "var(--ds-accent-soft)", color: "var(--ds-success)" }}>
                {status}
              </p>
            ) : null}
            {error ? (
              <p className="rounded-[var(--ds-radius-md)] px-3 py-2 text-sm" style={{ background: "color-mix(in srgb, var(--ds-error) 12%, white)", color: "var(--ds-error)" }}>
                {error}
              </p>
            ) : null}
            <button type="submit" disabled={loading} className="ds-filled ds-tap w-full disabled:opacity-70">
              {loading ? "Please wait…" : mode === "forgot" ? "Send reset link" : mode === "login" ? "Sign in" : "Create account"}
            </button>
          </form>
        ) : null}

        <p className="mt-6 text-center text-[0.75rem] leading-5" style={{ color: "var(--ds-text-muted)" }}>
          By continuing, you agree to our{" "}
          <Link href="/terms" className="underline underline-offset-2">
            Terms of Service
          </Link>{" "}
          and{" "}
          <Link href="/privacy-policy" className="underline underline-offset-2">
            Privacy Policy
          </Link>
          .
        </p>

        <div className="relative z-10 mt-auto space-y-2 bg-gradient-to-t from-[var(--ds-bg)] via-[var(--ds-bg)] to-transparent pt-10 pb-2 text-center text-sm" style={{ color: "var(--ds-text-secondary)" }}>
          {mode === "login" ? (
            <button type="button" onClick={() => setMode("signup")} className="ds-tap inline-flex min-h-11 items-center gap-1 font-medium">
              New here? <span style={{ color: "var(--ds-accent)" }}>Create an account</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setShowEmail(true);
              }}
              className="ds-tap inline-flex min-h-11 items-center gap-1 font-medium"
            >
              Already have an account? <span style={{ color: "var(--ds-accent)" }}>Sign in</span>
            </button>
          )}
          <div className="mt-2">
            <button type="button" onClick={() => setMode("forgot")} className="ds-tap inline-flex min-h-11 items-center px-2 text-xs" style={{ color: "var(--ds-text-muted)" }}>
              Forgot password?
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
