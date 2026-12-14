import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

import { getDb } from "./mongo";

// Settings the admin changes in the app (Admin → Advertising), kept in the
// database so a change needs no deploy. Secrets (access tokens) are stored
// encrypted with a key made from AUTH_SECRET, and are never sent back to the
// browser: the admin page only learns whether one is set.

interface SettingDocument<T> {
  _id: string;
  value: T;
  updatedAt: Date;
  updatedBy?: string;
}

async function settings<T>() {
  return (await getDb()).collection<SettingDocument<T>>("settings");
}

export async function getSetting<T>(id: string): Promise<T | null> {
  const found = await (await settings<T>()).findOne({ _id: id });
  return found?.value ?? null;
}

export async function saveSetting<T>(id: string, value: T, updatedBy?: string) {
  await (await settings<T>()).updateOne({ _id: id }, { $set: { value, updatedAt: new Date(), ...(updatedBy ? { updatedBy } : {}) } }, { upsert: true });
}

function key() {
  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret) throw new Error("AUTH_SECRET is not configured.");
  return createHash("sha256").update(`inner-pause-settings:${secret}`).digest();
}

/** AES-256-GCM: "v1.<iv>.<tag>.<data>", base64url. */
export function encryptSecret(plain: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

/** The secret, or "" when it's missing or can't be read (AUTH_SECRET changed). */
export function decryptSecret(sealed: string | undefined | null) {
  if (!sealed) return "";
  try {
    const [version, iv, tag, data] = sealed.split(".");
    if (version !== "v1") return "";
    const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return "";
  }
}
