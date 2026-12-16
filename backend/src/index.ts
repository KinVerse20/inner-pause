import { serve } from "@hono/node-server";

import { createApp } from "./app";
import { getPort, loadBackendEnv } from "./env";
import { runMigrations } from "./migrations";
import { startPassReminders } from "./pass-reminders";
import { startReminderScheduler } from "./push-scheduler";
import { startRenderWorker } from "./render-store";

loadBackendEnv();

const app = createApp();
const port = getPort();

// Stored data first (migrations.ts): it must match this version before any
// request is answered. If the database can't be reached, start anyway (the
// health check reports it) and keep trying every 30 seconds until it's done.
async function migrate(): Promise<void> {
  try {
    await runMigrations();
  } catch (error) {
    console.error("[migrations] failed, trying again in 30 s:", error instanceof Error ? error.message : error);
    setTimeout(() => void migrate(), 30_000);
  }
}
await migrate();

serve({ fetch: app.fetch, port }, () => {
  console.log(`Inner Pause API listening on http://localhost:${port}`);
  // Renders card sounds in the background (backend/src/render-store.ts).
  // Sends Practice reminders by web push (backend/src/push-scheduler.ts).
  startReminderScheduler();
  // Emails people 7 days and 1 day before their Pass ends (backend/src/pass-reminders.ts).
  startPassReminders();
  startRenderWorker().catch((error) => console.error("[renders] worker failed to start:", error instanceof Error ? error.message : error));
});
