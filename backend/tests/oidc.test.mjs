import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";

// Sign in with Google / Apple: only a genuine, current ID token for our own
// client id, with a verified email, names a person (src/auth/oidc.ts).
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", alg: "RS256", use: "sig" };
const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");

function token(claims, { kid = "k1", key = privateKey, alg = "RS256" } = {}) {
  const head = b64({ alg, kid, typ: "JWT" });
  const body = b64(claims);
  return `${head}.${body}.${sign("RSA-SHA256", Buffer.from(`${head}.${body}`), key).toString("base64url")}`;
}

const now = Date.now();
const good = { iss: "https://accounts.google.com", aud: "client-123", exp: Math.floor(now / 1000) + 600, sub: "g-1", email: "Asha@Example.com", email_verified: true, name: "Asha" };

test("a genuine Google ID token names the person; anything off is refused", async () => {
  process.env.GOOGLE_CLIENT_ID = "client-123";
  const { verifyIdToken, providerConfigured } = await import("../src/auth/oidc.ts");
  const check = (t) => verifyIdToken("google", t, { now, keys: [jwk] });
  assert.equal(providerConfigured("google"), true);
  assert.deepEqual(await check(token(good)), { provider: "google", subject: "g-1", email: "asha@example.com", name: "Asha" });

  assert.equal(await check(token({ ...good, aud: "someone-else" })), null, "another app's token");
  assert.equal(await check(token({ ...good, iss: "https://evil.example" })), null, "wrong issuer");
  assert.equal(await check(token({ ...good, exp: Math.floor(now / 1000) - 3600 })), null, "expired");
  assert.equal(await check(token({ ...good, email_verified: false })), null, "unverified email");
  const other = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
  assert.equal(await check(token(good, { key: other })), null, "signed by someone else");
  assert.equal(await check(token(good, { kid: "unknown" })), null, "unknown key");
  assert.equal(await check(token(good, { alg: "none" })), null, "no algorithm");
  const [h, , s] = token(good).split(".");
  assert.equal(await check(`${h}.${b64({ ...good, email: "mallory@example.com" })}.${s}`), null, "changed after signing");
  assert.equal(await check("not.a.token"), null);
});

test("Apple tokens are checked against the Apple service id; a provider without its id is off", async () => {
  delete process.env.APPLE_SERVICE_ID;
  const { verifyIdToken, providerConfigured } = await import("../src/auth/oidc.ts");
  assert.equal(providerConfigured("apple"), false);
  const apple = { ...good, iss: "https://appleid.apple.com", aud: "in.theinnerpause.web", email_verified: "true" };
  assert.equal(await verifyIdToken("apple", token(apple), { now, keys: [jwk] }), null, "off without APPLE_SERVICE_ID");
  process.env.APPLE_SERVICE_ID = "in.theinnerpause.web";
  assert.equal((await verifyIdToken("apple", token(apple), { now, keys: [jwk] }))?.email, "asha@example.com");
});
