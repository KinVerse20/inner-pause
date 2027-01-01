// The ad funnel readout (docs/FUNNEL.md): each step's sessions, split A1 / B1
// / generic, with step-to-step conversion, from the funnel store; then the
// same estimated from the older events (for the days before it).
//
//   cd backend && npx tsx scripts/funnel-report.ts [--since 2026-12-28] [--json]

import { FUNNEL_ADS_LIVE } from "@inner-pause/shared";

import { loadBackendEnv } from "../src/env";
import { formatFunnelReport, funnelEstimateFromEvents, funnelReport } from "../src/funnel-store";
import { closeMongo } from "../src/mongo";

loadBackendEnv();
const args = process.argv.slice(2);
const sinceArg = args[args.indexOf("--since") + 1];
const sinceDay = args.includes("--since") && sinceArg ? sinceArg : FUNNEL_ADS_LIVE;
const since = new Date(/^\d{4}-\d{2}-\d{2}$/.test(sinceDay) ? `${sinceDay}T00:00:00+05:30` : sinceDay);
if (Number.isNaN(since.getTime())) {
  console.error("--since must be a date like 2026-12-28");
  process.exit(1);
}

try {
  const [report, estimate] = await Promise.all([funnelReport(since), funnelEstimateFromEvents(since)]);
  if (args.includes("--json")) console.log(JSON.stringify({ report, estimate }, null, 2));
  else console.log(`${formatFunnelReport(report)}\n\nEstimate from the older events:\n${formatFunnelReport(estimate)}`);
} finally {
  await closeMongo();
}
// Nothing else to wait for (a driver timer can keep Node open).
process.exit(0);
