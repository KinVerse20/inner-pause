"use client";

import { apiFetch } from "@/lib/api";
import type { AuthUser } from "@/lib/auth-client";
import { readSource } from "@/lib/install-prompt";
import { arrivalPayload } from "@/lib/analytics";

// Continue with Google / Apple (backend/src/auth/oidc.ts). Each shows only
// when the server has its id set (GET /api/auth/providers), so switching one
// on needs no new build. Neither works inside Instagram's or Facebook's own
// browser (Google refuses embedded browsers), so there it's email only.

export interface Providers {
  google: { clientId: string } | null;
  apple: { serviceId: string } | null;
}

export async function getProviders(): Promise<Providers> {
  try {
    const response = await apiFetch("/api/auth/providers", { cache: "no-store" });
    if (!response.ok) return { google: null, apple: null };
    return (await response.json()) as Providers;
  } catch {
    return { google: null, apple: null };
  }
}

const loaded = new Map<string, Promise<void>>();

function loadScript(src: string) {
  const existing = loaded.get(src);
  if (existing) return existing;
  const promise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loaded.delete(src);
      reject(new Error("The sign in window didn't load. Check your connection."));
    };
    document.head.appendChild(script);
  });
  loaded.set(src, promise);
  return promise;
}

/** Sends a provider's ID token to the server: the account it signs in to, and whether it was just made. */
export async function signInWithIdToken(provider: "google" | "apple", idToken: string, fullName = "") {
  const response = await apiFetch("/api/auth/oidc", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ provider, idToken, fullName, source: readSource() ?? undefined, ...arrivalPayload() }),
  });
  const payload = (await response.json().catch(() => ({}))) as { user?: AuthUser; created?: boolean; error?: string };
  if (!response.ok || !payload.user) throw new Error(payload.error ?? "We couldn't confirm that sign in. Please try again.");
  return { user: payload.user, created: Boolean(payload.created) };
}

interface GoogleId {
  initialize: (options: { client_id: string; callback: (response: { credential?: string }) => void; ux_mode?: "popup"; itp_support?: boolean }) => void;
  renderButton: (element: HTMLElement, options: Record<string, unknown>) => void;
}

/** Draws Google's own "Continue with Google" button into `element`; `onToken` gets the ID token. */
export async function renderGoogleButton(element: HTMLElement, clientId: string, onToken: (token: string) => void) {
  await loadScript("https://accounts.google.com/gsi/client");
  const google = (window as Window & { google?: { accounts?: { id?: GoogleId } } }).google?.accounts?.id;
  if (!google) throw new Error("Google sign in didn't load.");
  google.initialize({
    client_id: clientId,
    ux_mode: "popup",
    itp_support: true,
    callback: (response) => {
      if (response.credential) onToken(response.credential);
    },
  });
  google.renderButton(element, { theme: "outline", size: "large", shape: "pill", text: "continue_with", width: Math.min(element.clientWidth || 320, 400) });
}

interface AppleSignInResponse {
  authorization?: { id_token?: string };
  user?: { name?: { firstName?: string; lastName?: string } };
}

/** Opens Sign in with Apple: the ID token and (the first time only) the name. */
export async function appleSignIn(serviceId: string) {
  await loadScript("https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js");
  const apple = (window as Window & { AppleID?: { auth: { init: (options: Record<string, unknown>) => void; signIn: () => Promise<AppleSignInResponse> } } }).AppleID;
  if (!apple) throw new Error("Apple sign in didn't load.");
  apple.auth.init({ clientId: serviceId, scope: "name email", redirectURI: `${window.location.origin}/auth`, usePopup: true });
  const response = await apple.auth.signIn();
  const token = response.authorization?.id_token;
  if (!token) throw new Error("Apple didn't confirm the sign in.");
  const name = [response.user?.name?.firstName, response.user?.name?.lastName].filter(Boolean).join(" ");
  return { token, name };
}
