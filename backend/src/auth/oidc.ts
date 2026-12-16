import { createPublicKey, verify, type JsonWebKey } from "node:crypto";

// Sign in with Google and Apple: both hand the app a signed ID token (a JWT)
// that says who the person is. It's checked here against the provider's
// published keys: signature (RS256), issuer, audience (our own client id),
// expiry, and a verified email. Configured with GOOGLE_CLIENT_ID and
// APPLE_SERVICE_ID; each provider is off until its id is set.

export type Provider = "google" | "apple";

const PROVIDERS: Record<Provider, { issuers: string[]; jwksUrl: string; audience: () => string }> = {
  google: {
    issuers: ["https://accounts.google.com", "accounts.google.com"],
    jwksUrl: "https://www.googleapis.com/oauth2/v3/certs",
    audience: () => process.env.GOOGLE_CLIENT_ID?.trim() ?? "",
  },
  apple: {
    issuers: ["https://appleid.apple.com"],
    jwksUrl: "https://appleid.apple.com/auth/keys",
    audience: () => process.env.APPLE_SERVICE_ID?.trim() ?? "",
  },
};

export const providerConfigured = (provider: Provider) => Boolean(PROVIDERS[provider].audience());

export interface VerifiedIdentity {
  provider: Provider;
  /** The provider's own id for the person (never changes). */
  subject: string;
  email: string;
  name: string;
}

// Keys are cached for an hour; a token signed with a key we haven't seen
// fetches them again (providers rotate keys).
const keyCache = new Map<Provider, { keys: Array<JsonWebKey & { kid?: string }>; at: number }>();

async function keysFor(provider: Provider, kid: string) {
  const cached = keyCache.get(provider);
  if (cached && Date.now() - cached.at < 60 * 60 * 1000 && cached.keys.some((key) => key.kid === kid)) return cached.keys;
  const response = await fetch(PROVIDERS[provider].jwksUrl, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`Couldn't fetch ${provider} keys (HTTP ${response.status}).`);
  const { keys } = (await response.json()) as { keys: Array<JsonWebKey & { kid?: string }> };
  keyCache.set(provider, { keys, at: Date.now() });
  return keys;
}

const decodePart = <T>(part: string): T => JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as T;

/**
 * The person an ID token names, or null when it isn't genuine, isn't for
 * us, has expired, or has no verified email. `keys` stands in for the
 * provider's published keys in tests.
 */
export async function verifyIdToken(
  provider: Provider,
  token: string,
  options: { now?: number; keys?: Array<JsonWebKey & { kid?: string }> } = {},
): Promise<VerifiedIdentity | null> {
  const audience = PROVIDERS[provider].audience();
  if (!audience || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const header = decodePart<{ alg?: string; kid?: string }>(parts[0]);
    const claims = decodePart<{
      iss?: string;
      aud?: string | string[];
      exp?: number;
      sub?: string;
      email?: string;
      email_verified?: boolean | string;
      name?: string;
      given_name?: string;
    }>(parts[1]);
    if (header.alg !== "RS256" || !header.kid) return null;
    const keys = options.keys ?? (await keysFor(provider, header.kid));
    const jwk = keys.find((key) => key.kid === header.kid);
    if (!jwk) return null;
    const signed = verify("RSA-SHA256", Buffer.from(`${parts[0]}.${parts[1]}`), createPublicKey({ key: jwk, format: "jwk" }), Buffer.from(parts[2], "base64url"));
    if (!signed) return null;

    const now = Math.floor((options.now ?? Date.now()) / 1000);
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!claims.iss || !PROVIDERS[provider].issuers.includes(claims.iss)) return null;
    if (!audiences.includes(audience)) return null;
    if (!claims.exp || claims.exp < now - 60) return null;
    const verifiedEmail = claims.email_verified === true || claims.email_verified === "true";
    if (!claims.sub || !claims.email || !verifiedEmail) return null;
    return { provider, subject: claims.sub, email: claims.email.toLowerCase(), name: (claims.name ?? claims.given_name ?? "").slice(0, 80) };
  } catch {
    return null;
  }
}
