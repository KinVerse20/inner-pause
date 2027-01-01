import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { NextConfig } from "next";

function loadEnvFile(path: string) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

const frontendDir = process.cwd();
loadEnvFile(resolve(frontendDir, "../.env"));
loadEnvFile(resolve(frontendDir, "../.env.local"));
loadEnvFile(resolve(frontendDir, ".env"));
loadEnvFile(resolve(frontendDir, ".env.local"));

const apiOrigin = (process.env.API_URL ?? "http://localhost:4000").replace(/\/$/, "");

const nextConfig: NextConfig = {
  transpilePackages: ["@inner-pause/shared"],
  // Old ad links went to /explore (Muse's landing review, 25 Dec 2026): send
  // them to the landing page. The ad's utm_ tags and click id pass through.
  async redirects() {
    return [{ source: "/explore", destination: "/welcome", permanent: false }];
  },
  // The soundscapes review page is internal: open to anyone with the link,
  // not listed by search engines.
  async headers() {
    return [{ source: "/soundscapes/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }];
  },
  async rewrites() {
    return [
      // /soundscapes is a page of its own (public/soundscapes), outside the
      // app's layout: no sign in, no Meta Pixel and no event counts.
      { source: "/soundscapes", destination: "/soundscapes/index.html" },
      {
        source: "/api/:path*",
        destination: `${apiOrigin}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
