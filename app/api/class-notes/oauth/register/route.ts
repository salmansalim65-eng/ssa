import { allowedRedirect, oauthKey, seal } from "@/lib/class-notes/oauth";

export const dynamic = "force-dynamic";

const bad = (error: string, error_description: string) =>
  Response.json({ error, error_description }, { status: 400, headers: { "Cache-Control": "no-store" } });

/**
 * Dynamic client registration (RFC 7591) for the Class Notes MCP sign-in. Nothing is stored: the client id is the
 * client's redirect addresses, sealed. Only ChatGPT / OpenAI addresses are accepted.
 */
export async function POST(request: Request) {
  const key = oauthKey();
  if (!key) return Response.json({ error: "server_error" }, { status: 503 });
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return bad("invalid_client_metadata", "Send JSON.");
  }
  const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris : [];
  if (!uris.length || uris.length > 5 || !uris.every(allowedRedirect))
    return bad("invalid_redirect_uri", "Only ChatGPT (chatgpt.com / openai.com) https redirect addresses are allowed.");
  const name = typeof body.client_name === "string" && body.client_name.trim() ? body.client_name.trim().slice(0, 80) : "ChatGPT";
  const client_id = seal({ k: "cid", r: uris as string[], n: name }, key);
  return Response.json(
    {
      client_id,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: name,
      redirect_uris: uris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
