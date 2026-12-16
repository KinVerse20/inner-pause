import { Hono } from "hono";

import { getSessionUser } from "../auth/session";
import { cleanContext, recordEvents } from "../events-store";
import { readJsonObject } from "../http";
import { countRecent, recordEvent } from "../rate-limit";
import { clientIp } from "../client-ip";
import { ObjectId } from "mongodb";

export const eventRoutes = new Hono();

// The app's own analytics (events-store.ts): a small batch at a time, from
// anyone (most landing visitors aren't signed in), so it's capped per
// address. Signed in, events join the account by its id.
eventRoutes.post("/", async (c) => {
  const key = `events:${clientIp(c)}`;
  if (countRecent(key, 60_000) >= 60) return c.json({ ok: false }, 429);
  recordEvent(key, 60_000);
  const body = await readJsonObject(c);
  if (!body || !Array.isArray(body.events)) return c.json({ error: "Expected { events: [...] }." }, 400);
  const session = getSessionUser(c);
  const userId = session && ObjectId.isValid(session.id) ? new ObjectId(session.id) : null;
  const stored = await recordEvents(body.events as Array<{ name: unknown }>, { ...cleanContext(body.context), userId });
  return c.json({ ok: true, stored });
});
