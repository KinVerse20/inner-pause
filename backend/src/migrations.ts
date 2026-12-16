import { getDb, usersCollection } from "./mongo";

// One-time changes to stored data, each run once per database when the API
// starts, in order, and recorded in `migrations` so a restart never repeats
// one. Each must be safe to run again if it stopped halfway.

interface Migration {
  id: string;
  run: () => Promise<string>;
}

const MIGRATIONS: Migration[] = [
  {
    // 14 Dec 2026: new accounts get one free Pause instead of 3 free days.
    // Every account that exists now keeps the days it was promised.
    id: "2026-12-14-existing-accounts-keep-free-days",
    run: async () => {
      const users = await usersCollection();
      const result = await users.updateMany({ trialPlan: { $exists: false }, freePause: { $exists: false } }, { $set: { trialPlan: "days" } });
      return `${result.modifiedCount} account(s) keep their 3 free days`;
    },
  },
  {
    // 16 Dec 2026: new accounts confirm their email with a code before the
    // free Pause. Accounts that exist now aren't asked.
    id: "2026-12-16-existing-accounts-email-confirmed",
    run: async () => {
      const users = await usersCollection();
      const result = await users.updateMany({ emailVerifiedAt: { $exists: false } }, [{ $set: { emailVerifiedAt: "$createdAt" } }]);
      return `${result.modifiedCount} existing account(s) count as confirmed`;
    },
  },
];

export async function runMigrations() {
  const done = (await getDb()).collection<{ _id: string; ranAt: Date; result: string }>("migrations");
  for (const migration of MIGRATIONS) {
    if (await done.findOne({ _id: migration.id })) continue;
    const result = await migration.run();
    await done.updateOne({ _id: migration.id }, { $setOnInsert: { ranAt: new Date(), result } }, { upsert: true });
    console.log(`[migrations] ${migration.id}: ${result}`);
  }
}
