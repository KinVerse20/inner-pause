import { SERVER_FUNNEL_STEPS, isFunnelStep } from "@inner-pause/shared";
import { Hono } from "hono";

import { clientIp } from "../client-ip";
import { funnelSessionOf, recordFunnelStep } from "../funnel-store";
import { readJsonObject } from "../http";
import { countRecent, recordEvent } from "../rate-limit";

export const funnelRoutes = new Hono();

// The app's funnel steps (funnel-store.ts): { step, funnel: { sid, variant } }.
// Anyone may send them (most are signed out), capped per address. Sign up,
// checkout and purchase aren't taken from here: the server records those.
funnelRoutes.post("/", async (c) => {
  const key = `funnel:${clientIp(c)}`;
  if (countRecent(key, 60_000) >= 40) return c.json({ ok: false }, 429);
  recordEvent(key, 60_000);
  const body = await readJsonObject(c);
  const session = funnelSessionOf(body?.funnel);
  if (!body || !session || !isFunnelStep(body.step) || SERVER_FUNNEL_STEPS.includes(body.step)) return c.json({ error: "Expected { step, funnel: { sid, variant } }." }, 400);
  const added = await recordFunnelStep(body.step, session);
  return c.json({ ok: true, added });
});
