import { oauthKey, pkceOk, seal, unseal } from "@/lib/class-notes/oauth";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store", Pragma: "no-cache" };
const bad = (error: string, error_description: string, status = 400) =>
  Response.json({ error, error_description }, { status, headers });

async function form(request: Request): Promise<Record<string, string>> {
  const type = request.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const j = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(j).map(([k, v]) => [k, String(v ?? "")]));
  }
  return Object.fromEntries(new URLSearchParams(await request.text()));
}

/**
 * The Class Notes MCP sign-in's token endpoint: an authorization code (with its PKCE verifier) or a refresh token
 * becomes a sealed access token for /api/class-notes/mcp. The Class Notes token inside is checked by the database on every call.
 */
export async function POST(request: Request) {
  const key = oauthKey();
  if (!key) return bad("server_error", "Not configured", 503);
  const p = await form(request);

  if (p.grant_type === "authorization_code") {
    const code = unseal(p.code, "code", key);
    if (!code || code.e < Date.now() / 1000) return bad("invalid_grant", "The code is wrong or out of date. Connect again.");
    if (p.redirect_uri && p.redirect_uri !== code.r) return bad("invalid_grant", "redirect_uri does not match.");
    if (p.client_id && p.client_id !== code.c) return bad("invalid_grant", "client_id does not match.");
    if (!pkceOk(p.code_verifier, code.ch)) return bad("invalid_grant", "code_verifier does not match.");
    return Response.json(
      {
        access_token: seal({ k: "at", t: code.t, s: code.s }, key),
        refresh_token: seal({ k: "rt", t: code.t, s: code.s }, key),
        token_type: "Bearer",
        scope: code.s,
      },
      { headers },
    );
  }

  if (p.grant_type === "refresh_token") {
    const rt = unseal(p.refresh_token, "rt", key);
    if (!rt) return bad("invalid_grant", "The refresh token is wrong. Connect again.");
    return Response.json(
      { access_token: seal({ k: "at", t: rt.t, s: rt.s }, key), refresh_token: p.refresh_token, token_type: "Bearer", scope: rt.s },
      { headers },
    );
  }

  return bad("unsupported_grant_type", "Use authorization_code or refresh_token.");
}
