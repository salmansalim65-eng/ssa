import "server-only";

/**
 * Reading one person's own OneNote, and nothing else.
 *
 * The notebook being copied lives in a PERSONAL Microsoft account, so the sign
 * in goes to the `consumers` tenant: a work account cannot be used by mistake,
 * and the office's Microsoft 365 is not involved.
 *
 * The permission asked for is `Notes.Read` and no more. There is no scope here
 * that can write, move or delete anything in OneNote, so a bug in this file
 * cannot damage the notebook it is reading — the worst it can do is read a
 * page twice. `offline_access` is asked for so the person does not have to
 * sign in again on the next import; `User.Read` only so the account they
 * joined can be shown back to them.
 */

const TENANT = "https://login.microsoftonline.com/consumers/oauth2/v2.0";
const GRAPH = "https://graph.microsoft.com/v1.0";

/** Read only. Nothing in this list can change anything in OneNote. */
export const SCOPES = ["offline_access", "User.Read", "Notes.Read"] as const;

export const CALLBACK_PATH = "/api/notes/onenote/callback";

export function microsoftOn(): boolean {
  return Boolean(process.env.MS_CLIENT_ID && process.env.MS_CLIENT_SECRET);
}

export function consentUrl(origin: string, state: string): string {
  const u = new URL(`${TENANT}/authorize`);
  u.searchParams.set("client_id", process.env.MS_CLIENT_ID ?? "");
  u.searchParams.set("response_type", "code");
  u.searchParams.set("redirect_uri", `${origin}${CALLBACK_PATH}`);
  u.searchParams.set("response_mode", "query");
  u.searchParams.set("scope", SCOPES.join(" "));
  u.searchParams.set("state", state);
  // Ask every time, so a refresh token is always issued and the person can see
  // which account they are joining.
  u.searchParams.set("prompt", "select_account");
  return u.toString();
}

type TokenAnswer = { access_token?: string; refresh_token?: string; error_description?: string; error?: string };

async function token(form: Record<string, string>): Promise<{ access: string; refresh: string }> {
  const res = await fetch(`${TENANT}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.MS_CLIENT_ID ?? "",
      client_secret: process.env.MS_CLIENT_SECRET ?? "",
      scope: SCOPES.join(" "),
      ...form,
    }),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as TokenAnswer;
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || `Microsoft: ${res.status}`);
  }
  return { access: data.access_token, refresh: data.refresh_token ?? "" };
}

export function exchangeCode(code: string, origin: string) {
  return token({ grant_type: "authorization_code", code, redirect_uri: `${origin}${CALLBACK_PATH}` });
}

export function refreshAccess(refresh: string) {
  return token({ grant_type: "refresh_token", refresh_token: refresh });
}

async function graph<T>(access: string, path: string): Promise<T> {
  const res = await fetch(`${GRAPH}${path}`, {
    headers: { Authorization: `Bearer ${access}` },
    cache: "no-store",
  });
  if (!res.ok) {
    const said = await res.text().catch(() => "");
    throw new Error(`Microsoft Graph ${res.status}${said ? ` — ${said.slice(0, 200)}` : ""}`);
  }
  return (await res.json()) as T;
}

type List<T> = { value: T[] };

export async function whoAmI(access: string): Promise<string> {
  const me = await graph<{ userPrincipalName?: string; mail?: string; displayName?: string }>(access, "/me");
  return me.mail || me.userPrincipalName || me.displayName || "";
}

export type Notebook = { id: string; displayName: string };
export async function notebooks(access: string): Promise<Notebook[]> {
  const r = await graph<List<Notebook>>(access, "/me/onenote/notebooks?$select=id,displayName&$top=100");
  return r.value ?? [];
}

export type Section = { id: string; displayName: string };
export async function sectionsOf(access: string, notebookId: string): Promise<Section[]> {
  const r = await graph<List<Section>>(
    access,
    `/me/onenote/notebooks/${encodeURIComponent(notebookId)}/sections?$select=id,displayName&$top=100`,
  );
  return r.value ?? [];
}

export type Page = { id: string; title: string; lastModifiedDateTime: string };
export async function pagesOf(access: string, sectionId: string): Promise<Page[]> {
  const r = await graph<List<Page>>(
    access,
    `/me/onenote/sections/${encodeURIComponent(sectionId)}/pages` +
      "?$select=id,title,lastModifiedDateTime&$top=100&$orderby=createdDateTime",
  );
  return r.value ?? [];
}

/** A page's own XHTML, exactly as OneNote stores it. */
export async function pageHtml(access: string, pageId: string): Promise<string> {
  const res = await fetch(`${GRAPH}/me/onenote/pages/${encodeURIComponent(pageId)}/content`, {
    headers: { Authorization: `Bearer ${access}` },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Microsoft Graph ${res.status}`);
  return await res.text();
}

/** The most a single picture or clipped file may be, in bytes. */
export const MAX_ASSET_BYTES = 25 * 1024 * 1024;

/**
 * The bytes of one picture or clipped file.
 *
 * Fetched on the server with the person's own token: the address OneNote
 * gives is not public, and putting it on a page would both break when the
 * token expired and hand the address to anyone who looked.
 */
export async function resourceBytes(
  access: string,
  url: string,
): Promise<{ bytes: Uint8Array; contentType: string | null } | { tooBig: number }> {
  if (!url.startsWith(GRAPH) && !url.startsWith("https://graph.microsoft.com/")) {
    throw new Error("اجنبی پتہ");
  }
  const res = await fetch(url, { headers: { Authorization: `Bearer ${access}` }, cache: "no-store" });
  if (!res.ok) throw new Error(`Microsoft Graph ${res.status}`);
  const said = Number(res.headers.get("content-length") ?? 0);
  if (said > MAX_ASSET_BYTES) return { tooBig: said };
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.byteLength > MAX_ASSET_BYTES) return { tooBig: buf.byteLength };
  return { bytes: buf, contentType: res.headers.get("content-type") };
}
