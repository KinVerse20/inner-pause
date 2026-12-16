import { Hono } from "hono";

import { publicTracking } from "../meta";

export const configRoutes = new Hono();

// What the browser needs to know about ad measurement (meta.ts): whether the
// Pixel runs, its id, which events, and whether to ask first. No secrets.
configRoutes.get("/tracking", async (c) => {
  c.header("Cache-Control", "public, max-age=300");
  return c.json(await publicTracking());
});
