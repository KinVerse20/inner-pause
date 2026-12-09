import { MongoClient, type Collection, type Db } from "mongodb";

let client: MongoClient | null = null;
let db: Db | null = null;
let indexesReady = false;

export interface UserDocument {
  email: string;
  passwordHash: string;
  fullName: string;
  phone: string;
  createdAt: Date;
  updatedAt: Date;
  resetTokenHash?: string;
  resetTokenExpiresAt?: Date;
  /** Sessions issued before this are no longer accepted (auth/session.ts). */
  passwordChangedAt?: Date;
  /** The Inner Pause Pass (pass-store.ts): when the current one ends. */
  passExpiresAt?: Date;
  /** The lifetime Pass (pass-store.ts): never ends. No longer sold; earlier ones are kept. */
  passLifetime?: boolean;
  passActivatedAt?: Date;
  /** The ad that brought them (utm_* tags from /install), if any. */
  signupSource?: Record<string, string>;
  /** The free trial (pass-store.ts): when the first Pause started it. It runs TRIAL_DAYS from then. */
  trialStartedAt?: Date;
  /** Before 9 Dec the trial was 2 Pauses; the ones it counted. Read only by admin now. */
  trialPauseIds?: string[];
  /** The "trial ends today" email, once sent. */
  trialReminderSentAt?: Date;
  /** Sign up's optional "send me tips on WhatsApp" tick, and when it was given (consent record). */
  whatsappOptIn?: boolean;
  whatsappOptInAt?: Date;
  /** The end date the "Pass ends soon" emails were sent for, and the last one sent (days before: 7, then 1). */
  passReminderSentFor?: Date;
  passReminderDays?: number;
}

export function getMongoUri() {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new Error("MONGODB_URI is not configured.");
  }
  return uri;
}

export async function getDb(): Promise<Db> {
  if (db) return db;
  client = new MongoClient(getMongoUri());
  await client.connect();
  db = client.db();
  return db;
}

export async function usersCollection(): Promise<Collection<UserDocument>> {
  const database = await getDb();
  const users = database.collection<UserDocument>("users");
  if (!indexesReady) {
    await users.createIndex({ email: 1 }, { unique: true });
    indexesReady = true;
  }
  return users;
}

export async function pingMongo() {
  const database = await getDb();
  await database.command({ ping: 1 });
}

/** Closes the connection (tests; a graceful shutdown). The next getDb() reconnects. */
export async function closeMongo() {
  const open = client;
  client = null;
  db = null;
  await open?.close();
}
