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
  /** When the email was confirmed with a code (email-verification.ts), or by Google / Apple. */
  emailVerifiedAt?: Date;
  /** The current email code, hashed, until used or replaced. */
  emailCodeHash?: string;
  emailCodeExpiresAt?: Date;
  emailCodeAttempts?: number;
  emailCodeSentAt?: Date;
  resetTokenExpiresAt?: Date;
  /** Sessions issued before this are no longer accepted (auth/session.ts). */
  passwordChangedAt?: Date;
  /** The Inner Pause Pass (pass-store.ts): when the current one ends. */
  passExpiresAt?: Date;
  /** The one invite link this account used (invite-store.ts), and when its days end. */
  invite?: { code: string; at: Date; until?: Date };
  /** The lifetime Pass (pass-store.ts): never ends. No longer sold; earlier ones are kept. */
  passLifetime?: boolean;
  passActivatedAt?: Date;
  /** The ad that brought them (utm_* tags and Meta's fbclid from the landing page), if any. */
  signupSource?: Record<string, string>;
  /** The app's random id for the browser they signed up on, joining earlier visits to the account (events-store.ts). */
  anonId?: string;
  /** The kind of device they signed up on. */
  signupPlatform?: "ios" | "android" | "desktop" | "other";
  /** Allowed measuring ads with Meta (the cookie banner), and when. Unset means not asked or declined. */
  marketingConsent?: boolean;
  marketingConsentAt?: Date;
  /**
   * Which free trial this account has (pass-store.ts): "days" for accounts
   * made before 14 Dec (set once by migrations.ts), missing for the one free
   * Pause every newer account gets.
   */
  trialPlan?: "days";
  /** The "days" trial: when the first Pause started it. It runs TRIAL_DAYS from then. */
  trialStartedAt?: Date;
  /** The one free Pause (pass-store.ts startFreePause), once started. */
  freePause?: FreePauseRecord;
  /** The trial since 16 Dec: one free Sleep and one free Calm Pause (pass-store.ts startFreePause). */
  freeKinds?: Partial<Record<"sleep" | "calm", FreeKindRecord>>;
  /** An admin gave the free Pause back: it isn't refused for a device or email that had one. */
  freePauseGranted?: boolean;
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

export interface FreeKindRecord {
  pauseId: string;
  startedAt: Date;
  /** When it had played FREE_PAUSE_COUNT_SECONDS: from then on it's used. */
  countedAt?: Date;
}

export interface FreePauseRecord {
  /** The Pause (its record id in the app) that is the free one. */
  pauseId: string;
  /** When it was first started (the retry window counts from here). */
  startedAt: Date;
  /** When it was listened to the end: from then on it's used. */
  completedAt?: Date;
  /** How many different Pauses have been the free one (at most FREE_PAUSE_ATTEMPTS). */
  attempts: number;
  /** Why it can't be used, when another account already used it on this device or email. */
  blocked?: "device" | "email";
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
