import { createClient } from "@supabase/supabase-js";

import { McpUnauthorized, handleMcp } from "@/lib/class-notes/mcp";
import { canWrite, isSealed, oauthKey, originOf, unseal } from "@/lib/class-notes/oauth";

export const dynamic = "force-dynamic";

const MAX_BYTES = 200_000;

const unauthorized = (request: Request) =>
  Response.json(
    {
      jsonrpc: "2.0",
      id: null,
      error: { code: -32001, message: "Not connected, or the connection was stopped. Connect SSA Class Notes again." },
    },
    {
      status: 401,
      headers: {
        "WWW-Authenticate": `Bearer realm="ssa-class-notes", resource_metadata="${originOf(request.headers, request.url)}/.well-known/oauth-protected-resource"`,
      },
    },
  );

/**
 * The caller's Class Notes token and whether it may write: an OAuth access token
 * (sealed, with the scope the person allowed) or a plain token made on Class
 * Notes › Connection (its own read / save right is kept in the database).
 */
function credentials(request: Request) {
  const raw = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!raw) return null;
  if (!isSealed(raw)) return { token: raw, write: true };
  const key = oauthKey();
  const at = key ? unseal(raw, "at", key) : null;
  return at ? { token: at.t, write: canWrite(at.s) } : null;
}

/**
 * SSA's MCP server for Class Notes (Streamable HTTP; one JSON answer per request,
 * no sessions, no SSE stream). It holds no key: it connects with the public anon
 * key, which reaches nothing but the core.gpt_class_* functions, and those check
 * the token.
 */
export async function POST(request: Request) {
  const cred = credentials(request);
  if (!cred) return unauthorized(request);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon)
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32603, message: "Not configured" } }, { status: 503 });
  const supabase = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });

  const raw = await request.text();
  if (raw.length > MAX_BYTES)
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Too large" } }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }

  const be = {
    rpc: async (fn: string, args: Record<string, unknown>) => {
      const { data, error } = await supabase.schema("core").rpc(fn, { p_token: cred.token, ...args });
      return { data, error };
    },
    canWrite: cred.write,
  };

  const messages = Array.isArray(body) ? body : [body];
  try {
    // a client must not start with a stopped token: check it when it connects
    if (messages.some((m) => (m as { method?: string })?.method === "initialize")) {
      const { error } = await be.rpc("gpt_class_courses", {});
      if (error?.code === "42501") return unauthorized(request);
    }
    const answers = (await Promise.all(messages.map((m) => handleMcp(m as never, be)))).filter((a) => a !== null);
    if (!answers.length) return new Response(null, { status: 202 });
    return Response.json(Array.isArray(body) ? answers : answers[0], { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof McpUnauthorized) return unauthorized(request);
    console.error("class-notes mcp", e);
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32603, message: "Internal error" } }, { status: 500 });
  }
}

/** No server-to-client stream: this server answers each request directly. */
export function GET() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}

/** No sessions to end. */
export function DELETE() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
