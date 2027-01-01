"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { IconApple, IconChevronRight } from "@/components/pause-icons";
import { HarmonyFormVisual } from "@/components/harmony-form-visual";
import { Reveal } from "@/components/reveal";
import { applyServerAccount } from "@/lib/account-store";
import { login, requestPasswordReset, signup } from "@/lib/auth-client";
import { syncJournalNow } from "@/lib/journal-sync";
import { claimLocalDataFor } from "@/lib/privacy-controls";
import { VerifyEmail } from "@/components/verify-email";
import { connectPendingReminder } from "@/lib/programme-notifications";
import { setMvpAuthenticatedUser, upsertProfile } from "@/lib/mvp-storage";
import { track } from "@/lib/analytics";
import { GUEST_USED_OFFER, SIGNUP_OFFER } from "@/lib/offer";
import { inAppBrowser } from "@/lib/install-prompt";
import { funnelStep } from "@/lib/funnel";
import { appleSignIn, getProviders, renderGoogleButton, signInWithIdToken, type Providers } from "@/lib/social-sign-in";

export function AuthScreen() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Same-site paths only: "//host" and "/\host" would leave the app (an
  // open redirect after sign-in).
  const requested = searchParams.get("redirectTo") ?? "";
  const redirectTo = requested.startsWith("/") && !requested.startsWith("//") && !requested.startsWith("/\\") ? requested : "/";
  const routeMessage = searchParams.get("message");
  // Entry's "I have an account" opens straight on sign-in.
  const startMode = searchParams.get("mode");
  const fromGuest = searchParams.get("from") === "guest";
  const [mode, setMode] = useState<"login" | "signup" | "forgot" | "verify">(startMode === "login" ? "login" : startMode === "verify" ? "verify" : "signup");
  // The form shows straight away: one tap fewer between the ad and the Pause.
  const [providers, setProviders] = useState<Providers>({ google: null, apple: null });
  const googleRef = useRef<HTMLDivElement>(null);
  const [showPhone, setShowPhone] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // Optional (founder, 9 Dec): a mobile number, and a tick for tips on WhatsApp.
  const [phone, setPhone] = useState("");
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState(routeMessage ?? "");
  const [error, setError] = useState("");

  const rememberUser = (user: { id: string; email: string; fullName: string }, newAccount = false) => {
    // Another account's journal, Moments and Pauses on this phone go first,
    // before anything syncs (lib/privacy-controls.ts claimLocalDataFor).
    claimLocalDataFor(user.id, { newAccount });
    setMvpAuthenticatedUser(user.id);
    // Signed in means past Entry too, so Home doesn't send them back to it.
    upsertProfile({ fullName: user.fullName, email: user.email, onboardingCompleted: true });
    applyServerAccount(user);
    // A Practice reminder chosen while signed out connects now.
    void connectPendingReminder();
    void syncJournalNow();
  };

  const finishSignIn = (user: Awaited<ReturnType<typeof signup>>, created: boolean, method: string) => {
    if (created) track("sign_up", { with_phone: false, method }, { eventId: `signup-${user.id}` });
    else track("login", { method });
    rememberUser(user, created);
    router.replace(redirectTo ?? "/");
    router.refresh();
  };

  // Counted once per visit to the sign up form (the funnel's "Registration
  // started"), with where it was opened from.
  const signupCounted = useRef(false);
  useEffect(() => {
    if (mode !== "signup" || signupCounted.current) return;
    signupCounted.current = true;
    funnelStep("signup_view");
    track("sign_up_started", { from: redirectTo === "/start" ? "landing" : redirectTo.split("/")[1] || "home" });
  }, [mode, redirectTo]);

  // Google and Apple show only when the server has them on, and never inside
  // Instagram's or Facebook's own browser (Google refuses it there).
  useEffect(() => {
    if (inAppBrowser()) return;
    let active = true;
    void getProviders().then((found) => {
      if (active) setProviders(found);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const clientId = providers.google?.clientId;
    if (!clientId || !googleRef.current || mode === "forgot") return;
    renderGoogleButton(googleRef.current, clientId, (token) => {
      setError("");
      setLoading(true);
      signInWithIdToken("google", token)
        .then(({ user, created }) => finishSignIn(user, created, "google"))
        .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Google sign in failed."))
        .finally(() => setLoading(false));
    }).catch(() => setProviders((current) => ({ ...current, google: null })));
    // finishSignIn reads the latest redirect; rendering once per client id is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [providers.google?.clientId, mode]);

  const continueWithApple = async () => {
    const serviceId = providers.apple?.serviceId;
    if (!serviceId) return;
    setError("");
    setLoading(true);
    try {
      const { token, name: appleName } = await appleSignIn(serviceId);
      const { user, created } = await signInWithIdToken("apple", token, appleName);
      finishSignIn(user, created, "apple");
    } catch (caught) {
      // Closing Apple's window isn't an error worth showing.
      const message = caught instanceof Error ? caught.message : "";
      if (message && !/popup_closed|user_cancelled/i.test(message)) setError(message);
    } finally {
      setLoading(false);
    }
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
        setStatus("If this email has an account, we have sent a link to choose a new password. The link works for 1 hour.");
        return;
      }

      if (!password) {
        setError("Password is required.");
        return;
      }

      if (mode === "signup") {
        const user = await signup({ email, password, fullName: name, phone: phone.trim(), whatsappOptIn: Boolean(phone.trim()) && whatsappOptIn });
        track("sign_up", { with_phone: Boolean(phone.trim()), method: "email" }, { eventId: `signup-${user.id}` });
        rememberUser(user, true);
        // The code from the email comes next, before the free Pause.
        if (user.emailVerified === false) {
          setMode("verify");
          return;
        }
        router.replace(redirectTo ?? "/");
        router.refresh();
        return;
      }

      const user = await login({ email, password });
      track("login", { method: "email" });
      rememberUser(user);
      router.replace(redirectTo ?? "/");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Sign in did not work. Please try again.");
    } finally {
      setLoading(false);
    }
  };


  if (mode === "verify") return <VerifyEmail redirectTo={redirectTo} onStartAgain={() => setMode("signup")} />;

  const headline = mode === "forgot" ? "Reset password" : mode === "login" ? "Welcome back" : "Create your account";
  const subhead =
    mode === "forgot"
      ? "We will send a link to your email to set a new password."
      : mode === "login"
        ? "Sign in to continue."
        : fromGuest
          ? GUEST_USED_OFFER
          : SIGNUP_OFFER;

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

        {mode !== "forgot" && (providers.google || providers.apple) ? (
          <Reveal className="mt-7 space-y-3" delay={0.1}>
            {providers.apple ? (
              <button type="button" onClick={() => void continueWithApple()} disabled={loading} className="ds-outlined ds-tap w-full">
                <IconApple className="h-5 w-5" />
                Continue with Apple
              </button>
            ) : null}
            {providers.google ? <div ref={googleRef} className="flex min-h-11 w-full justify-center" /> : null}
            <p className="flex items-center gap-3 pt-1 text-[0.78rem]" style={{ color: "var(--ds-text-muted)" }}>
              <span className="h-px flex-1" style={{ background: "var(--ds-border)" }} aria-hidden="true" />
              or with email
              <span className="h-px flex-1" style={{ background: "var(--ds-border)" }} aria-hidden="true" />
            </p>
          </Reveal>
        ) : null}

        {(
          <form
            className="ds-card mt-6 space-y-3 p-4"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            {mode === "signup" ? (
              <label className="block">
                <span className="text-sm font-medium">Your name</span>
                <input value={name} onChange={(event) => setName(event.target.value)} className="ds-field mt-1.5" autoComplete="given-name" />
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
            {mode === "signup" && !showPhone ? (
              <button type="button" onClick={() => setShowPhone(true)} className="ds-tap min-h-11 text-sm font-medium" style={{ color: "var(--ds-accent)" }}>
                + Add a mobile number (optional)
              </button>
            ) : null}
            {mode === "signup" && showPhone ? (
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
        )}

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
              onClick={() => setMode("login")}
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
