import "server-only";

import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * OAuth 2.1 for the SSA Class Notes MCP server (/api/class-notes/mcp), as ChatGPT's
 * "Add custom MCP server" form asks for it. Nothing is stored for it: the client id,
 * the authorization code and the access / refresh tokens are sealed (AES-256-GCM)
 * with a key only the server holds, and carry inside them a Class Notes token
 * (core.create_class_ai_token, migration 0156) that the database checks — and that
 * can be stopped — on Class Notes › Connection. Scopes:
 *   class_notes.read  — find and read this company's classes, topics and notes;
 *   class_notes.write — also save written notes into an existing class as a draft.
 * Nothing else of SSA is reachable through it.
 */

export const SCOPE_READ = "class_notes.read";
export const SCOPE_WRITE = "class_notes.write";
export const SCOPES = [SCOPE_READ, SCOPE_WRITE];
export const CODE_SECONDS = 300;
export const MCP_PATH = "/api/class-notes/mcp";
const PREFIX = "ssacn1.";

export type Sealed =
  | { k: "cid"; r: string[]; n: string }
  | { k: "code"; t: string; s: string; c: string; r: string; ch: string; e: number }
  | { k: "at"; t: string; s: string }
  | { k: "rt"; t: string; s: string };

/** The sealing key: from CLASS_NOTES_OAUTH_SECRET, else derived from the service-role key (server only). */
export function oauthKey(): Buffer | null {
  const secret = process.env.CLASS_NOTES_OAUTH_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  return secret ? createHash("sha256").update(`ssa-class-notes-mcp-oauth:v1:${secret}`).digest() : null;
}

export function seal(data: Sealed, key: Buffer) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([c.update(JSON.stringify(data), "utf8"), c.final()]);
  return PREFIX + Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url");
}

export function unseal<K extends Sealed["k"]>(value: unknown, kind: K, key: Buffer): Extract<Sealed, { k: K }> | null {
  if (typeof value !== "string" || !value.startsWith(PREFIX) || value.length > 4000) return null;
  try {
    const raw = Buffer.from(value.slice(PREFIX.length), "base64url");
    if (raw.length < 29) return null;
    const d = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    const data = JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8")) as Sealed;
    return data?.k === kind ? (data as Extract<Sealed, { k: K }>) : null;
  } catch {
    return null;
  }
}

export const isSealed = (token: string) => token.startsWith(PREFIX);

/** Only ChatGPT / OpenAI may receive a code. */
export function allowedRedirect(uri: unknown): uri is string {
  if (typeof uri !== "string" || uri.length > 500) return false;
  try {
    const u = new URL(uri);
    if (u.protocol !== "https:" || u.username || u.password || u.hash) return false;
    const h = u.hostname.toLowerCase();
    return ["chatgpt.com", "openai.com"].some((d) => h === d || h.endsWith("." + d));
  } catch {
    return false;
  }
}

/** PKCE S256: base64url(sha256(verifier)) equals the challenge. */
export function pkceOk(verifier: unknown, challenge: string) {
  if (typeof verifier !== "string" || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return false;
  const a = Buffer.from(createHash("sha256").update(verifier).digest("base64url"));
  const b = Buffer.from(challenge);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const scopeOf = (allowWrite: boolean) => (allowWrite ? `${SCOPE_READ} ${SCOPE_WRITE}` : SCOPE_READ);
export const canWrite = (scope: string) => scope.split(/\s+/).includes(SCOPE_WRITE);

/** This site's address as the caller reached it (production or a preview). */
export function originOf(h: Headers, fallbackUrl?: string) {
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (host) {
    const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
    return `${proto.split(",")[0]}://${host.split(",")[0]}`;
  }
  return fallbackUrl ? new URL(fallbackUrl).origin : "";
}

export function authServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/class-notes/connect`,
    token_endpoint: `${origin}/api/class-notes/oauth/token`,
    registration_endpoint: `${origin}/api/class-notes/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: SCOPES,
  };
}

export function resourceMetadata(origin: string) {
  return {
    resource: `${origin}${MCP_PATH}`,
    resource_name: "SSA Class Notes",
    authorization_servers: [origin],
    scopes_supported: SCOPES,
    bearer_methods_supported: ["header"],
  };
}
