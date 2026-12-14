import type { PassState } from "@inner-pause/shared";

import { apiFetch } from "@/lib/api";
import { readSource } from "@/lib/install-prompt";
import { arrivalPayload } from "@/lib/analytics";
import { forgetJournalBackupOnThisDevice } from "@/lib/journal-sync";

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  /** The account's Inner Pause Pass. */
  pass?: PassState;
}

async function readError(response: Response) {
  try {
    const payload = (await response.json()) as { error?: string };
    return payload.error ?? "Something went wrong. Please try again.";
  } catch {
    return "Something went wrong. Please try again.";
  }
}

export async function signup(input: { email: string; password: string; fullName: string; phone?: string; whatsappOptIn?: boolean }) {
  const response = await apiFetch("/api/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    // The ad that brought them, if they came through /install.
    body: JSON.stringify({ ...input, source: readSource() ?? undefined, ...arrivalPayload() }),
  });
  if (!response.ok) throw new Error(await readError(response));
  const payload = (await response.json()) as { user: AuthUser };
  return payload.user;
}

export async function login(input: { email: string; password: string }) {
  const response = await apiFetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...input, ...arrivalPayload() }),
  });
  if (!response.ok) throw new Error(await readError(response));
  const payload = (await response.json()) as { user: AuthUser };
  return payload.user;
}

export async function logout() {
  forgetJournalBackupOnThisDevice();
  await apiFetch("/api/auth/logout", { method: "POST" });
}

/**
 * The signed-in user, or null when signed out. Throws when that can't be
 * known (server unreachable or erroring), so callers never mistake an
 * outage for a sign-out.
 */
export async function getCurrentUser() {
  const response = await apiFetch("/api/auth/me");
  if (!response.ok) throw new Error(await readError(response));
  const payload = (await response.json()) as { user: AuthUser | null };
  return payload.user ?? null;
}

/** Deletes the signed-in account on the server (You → Data & Privacy). */
export async function deleteServerAccount() {
  const response = await apiFetch("/api/auth/delete-account", { method: "POST" });
  if (!response.ok) throw new Error(await readError(response));
}

export async function requestPasswordReset(email: string) {
  const response = await apiFetch("/api/auth/forgot-password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  if (!response.ok) throw new Error(await readError(response));
}

export async function resetPassword(token: string, password: string) {
  const response = await apiFetch("/api/auth/reset-password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, password }),
  });
  if (!response.ok) throw new Error(await readError(response));
}

export async function updateProfile(input: { fullName?: string; phone?: string }) {
  const response = await apiFetch("/api/profile", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!response.ok) throw new Error(await readError(response));
  const payload = (await response.json()) as { user: AuthUser };
  return payload.user;
}

/** Dev-only: signs in as the local test listener (app/local-test-sign-in). */
export async function testSignIn() {
  const response = await apiFetch("/api/auth/test-sign-in", { method: "POST" });
  if (!response.ok) throw new Error(await readError(response));
  const payload = (await response.json()) as { user: AuthUser };
  return payload.user;
}

/**
 * A link to `path` on this site that signs the other browser in once
 * (backend auth/handoff.ts): for leaving Instagram's browser to install.
 * Null when it couldn't be made (then the plain link is used).
 */
export async function createHandoffUrl(path: string) {
  try {
    const response = await apiFetch("/api/auth/handoff", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    if (!response.ok) return null;
    const { token } = (await response.json()) as { token: string };
    const url = new URL(path, window.location.origin);
    url.searchParams.set("handoff", token);
    return url.toString();
  } catch {
    return null;
  }
}

/** Signs this browser in with a one-time link's token. The account, or null when the link is used or expired. */
export async function redeemHandoff(token: string) {
  try {
    const response = await apiFetch("/api/auth/handoff/redeem", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    if (!response.ok) return null;
    return ((await response.json()) as { user: AuthUser }).user;
  } catch {
    return null;
  }
}
