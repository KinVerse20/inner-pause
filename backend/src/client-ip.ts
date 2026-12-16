import type { Context } from "hono";

/**
 * The visitor's address. Behind Caddy on the server, the first address in
 * X-Forwarded-For (Caddy sets it); "local" in tests and local runs.
 */
export function clientIp(c: Context) {
  const forwarded = c.req.header("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || c.req.header("x-real-ip") || "local";
}
