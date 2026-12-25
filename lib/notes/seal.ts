import "server-only";

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * A Microsoft refresh token, sealed before it is stored.
 *
 * The token is the key to somebody's own OneNote. The row it sits in is theirs
 * alone by policy, but a policy does not help if a backup is copied or if
 * somebody can read the database directly — so what is stored is ciphertext,
 * and the key lives only in the server's environment. The database, its
 * backups, and anybody holding a copy of either, cannot use what they find.
 */
const PREFIX = "ssanote1.";

export function sealKey(): Buffer | null {
  const secret = process.env.NOTES_SEAL_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  return secret ? createHash("sha256").update(`ssa-my-notes-onenote:v1:${secret}`).digest() : null;
}

export function sealToken(value: string, key: Buffer): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([c.update(value, "utf8"), c.final()]);
  return PREFIX + Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url");
}

export function unsealToken(value: unknown, key: Buffer): string | null {
  if (typeof value !== "string" || !value.startsWith(PREFIX)) return null;
  try {
    const raw = Buffer.from(value.slice(PREFIX.length), "base64url");
    if (raw.length < 29) return null;
    const d = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}
