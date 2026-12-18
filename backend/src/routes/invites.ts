import { Hono } from "hono";

import { getVerifiedSession } from "../auth/session";
import { readJsonObject } from "../http";
import { claimInvite, invitesCollection, inviteStatus, normaliseCode } from "../invite-store";
import { recordServerEvent } from "../events-store";
import { usersCollection } from "../mongo";
import { passStateOf } from "../pass-store";

// Invite links (invite-store.ts): /invite/<CODE> in the app.
export const inviteRoutes = new Hono();

// What the link offers: open, full, ended or unknown. Nothing about who used it.
inviteRoutes.get("/:code", async (c) => {
  const code = normaliseCode(c.req.param("code"));
  const invite = code ? await (await invitesCollection()).findOne({ code }) : null;
  return c.json({ code, status: inviteStatus(invite), days: invite?.days ?? null });
});

// Signed in: take a place.
inviteRoutes.post("/claim", async (c) => {
  const verified = await getVerifiedSession(c);
  if (!verified) return c.json({ error: "Sign in first, so the days stay with your account." }, 401);
  const body = (await readJsonObject(c)) ?? {};
  const result = await claimInvite(verified.record._id, body.code);
  if (result.status === "claimed") await recordServerEvent("invite_claimed", { userId: verified.record._id }, { kind: normaliseCode(body.code), value: result.days });
  const user = await (await usersCollection()).findOne({ _id: verified.record._id });
  return c.json({ ...result, pass: user ? passStateOf(user) : null });
});
