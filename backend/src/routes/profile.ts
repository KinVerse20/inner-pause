import { Hono } from "hono";

import { getVerifiedSession, writeSession } from "../auth/session";
import { toPublicUser, updateUserProfile } from "../auth/users";
import { invalidBody, readJsonObject } from "../http";
import { usersCollection } from "../mongo";

export const profileRoutes = new Hono();

profileRoutes.post("/", async (c) => {
  const verified = await getVerifiedSession(c);
  if (!verified) {
    return c.json({ error: "Authentication required." }, 401);
  }

  const body = await readJsonObject(c);
  if (!body) return invalidBody(c);
  const updated = await updateUserProfile(verified.session.id, {
    fullName: typeof body.fullName === "string" ? body.fullName : undefined,
    phone: typeof body.phone === "string" ? body.phone : undefined,
  });
  if (!updated) {
    return c.json({ error: "Account not found." }, 404);
  }

  const user = toPublicUser(updated._id.toString(), updated);
  writeSession(c, user);
  return c.json({ ok: true, user });
});

// The cookie banner's answer (lib/analytics.ts setConsent), kept on the
// account so the server's Meta events follow it (meta.ts). Signed out, the
// answer stays in the browser and goes with sign up.
profileRoutes.post("/consent", async (c) => {
  const verified = await getVerifiedSession(c);
  if (!verified) return c.json({ ok: false }, 401);
  const body = await readJsonObject(c);
  if (!body || typeof body.marketing !== "boolean") return invalidBody(c);
  const users = await usersCollection();
  await users.updateOne(
    { _id: verified.record._id },
    body.marketing
      ? { $set: { marketingConsent: true, marketingConsentAt: new Date() } }
      : { $set: { marketingConsent: false, marketingConsentAt: new Date() } },
  );
  return c.json({ ok: true });
});
