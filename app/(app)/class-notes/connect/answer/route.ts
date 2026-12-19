import { allowedRedirect, CODE_SECONDS, oauthKey, scopeOf, seal, unseal } from "@/lib/class-notes/oauth";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const back = (uri: string, params: Record<string, string>) => {
  const u = new URL(uri);
  Object.entries(params).forEach(([k, v]) => v && u.searchParams.set(k, v));
  return u.toString();
};
const page = (message: string, status: number) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><title>Connect Sara</title><p style="font:16px system-ui;margin:2rem">${message
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")}</p>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  );

/**
 * The person's answer on the connect page, as a plain form POST, so the way back
 * to ChatGPT is a 303 of the whole window. "Allow" makes a Class Notes token in
 * the person's name (it shows on Class Notes › Sara connection, where it can be
 * stopped) and sends ChatGPT a short-lived, sealed code holding it.
 */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin && origin !== `https://${request.headers.get("host")}`)
    return page("This answer did not come from SSA's own page.", 403);
  const key = oauthKey();
  const form = await request.formData();
  const clientId = String(form.get("client_id") ?? "");
  const redirectUri = String(form.get("redirect_uri") ?? "");
  const state = String(form.get("state") ?? "");
  const challenge = String(form.get("code_challenge") ?? "");
  const client = key ? unseal(clientId, "cid", key) : null;
  if (!key || !client || !allowedRedirect(redirectUri) || !client.r.includes(redirectUri) || !challenge)
    return page("This connection request is not valid. Start again from ChatGPT (Connect).", 400);

  if (form.get("decision") !== "allow")
    return Response.redirect(back(redirectUri, { error: "access_denied", state }), 303);

  const allowWrite = form.get("allow_write") === "on";
  const supabase = await createClient();
  const { data: token, error } = await supabase.schema("core").rpc("create_class_ai_token", {
    p_name: `${client.n} (${allowWrite ? "read + save" : "read only"}) ${formatDate(new Date()).replaceAll("-", "/")}`,
    p_can_write: allowWrite,
  });
  if (error || !token) {
    console.error("class-notes connect", error?.code, error?.message);
    return page(error?.message ?? "Could not make the connection. Try again.", error?.code === "42501" ? 403 : 500);
  }
  const code = seal(
    {
      k: "code",
      t: token as string,
      s: scopeOf(allowWrite),
      c: clientId,
      r: redirectUri,
      ch: challenge,
      e: Math.floor(Date.now() / 1000) + CODE_SECONDS,
    },
    key,
  );
  return Response.redirect(back(redirectUri, { code, state }), 303);
}
