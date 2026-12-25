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

/**
 * What Graph said when it refused, kept rather than flattened into a sentence.
 *
 * Some refusals are the end of the import and some are one section's own
 * business — a section locked with a password is the second kind. Telling them
 * apart needs the status and Graph's own code, so they travel with the error
 * instead of being lost in a message nobody can match on.
 */
export class GraphError extends Error {
  readonly status: number;
  readonly code: string | null;

  constructor(status: number, code: string | null, said: string) {
    super(`Microsoft Graph ${status}${said ? ` — ${said.slice(0, 200)}` : ""}`);
    this.name = "GraphError";
    this.status = status;
    this.code = code;
  }
}

/** Graph's own error code, when it sent one. */
function codeOf(said: string): string | null {
  try {
    const body = JSON.parse(said) as { error?: { code?: string } };
    return body.error?.code ?? null;
  } catch {
    return null;
  }
}

/**
 * Is this a section the person has locked with a password in OneNote?
 *
 * OneNote keeps such a section encrypted, and Graph will not open it for
 * anybody — not for a password, not for a different permission. It is not a
 * fault to retry and not a reason to abandon the rest of the notebook: the
 * section simply stays in OneNote, and the import says so.
 */
export function isLockedSection(e: unknown): boolean {
  if (!(e instanceof GraphError)) return false;
  if (e.code === "20185") return true;
  return e.status === 403 && /encrypted section/i.test(e.message);
}

/**
 * How the import paces itself against Microsoft's limit.
 *
 * Graph counts requests per user and answers 429 when a notebook is read
 * faster than it allows. The first real import met that after 59 pages and
 * 100 files, and threw. So every request now waits a moment after the one
 * before — slow enough to stay under the limit, fast enough that a notebook
 * still comes in — and a 429 is WAITED OUT rather than thrown, for as long as
 * Microsoft's own Retry-After asks, a few times over.
 */
const PACE_MS = 120;
const RETRIES = 4;
/** The longest we will sit waiting for one 429 before giving the run back. */
const MAX_WAIT_MS = 60_000;

let lastCall = 0;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, Math.max(0, ms)));

async function paced(): Promise<void> {
  const since = Date.now() - lastCall;
  if (since < PACE_MS) await sleep(PACE_MS - since);
  lastCall = Date.now();
}

/**
 * Thrown when Microsoft asks for a wait longer than this run can give it.
 *
 * Not a failure: what has already come in is kept, and the person is told when
 * to press again. The seconds travel with it so the card can say that in
 * words, instead of showing somebody a raw 429.
 */
export class RateLimited extends Error {
  readonly retryAfterSeconds: number;

  constructor(seconds: number) {
    super(`Microsoft asked for ${seconds}s`);
    this.name = "RateLimited";
    this.retryAfterSeconds = seconds;
  }
}

/** The seconds Microsoft asked for, or a doubling guess when it said nothing. */
export function retryAfterSeconds(header: string | null, attempt: number): number {
  const said = Number(header);
  if (Number.isFinite(said) && said > 0) return Math.min(600, said);
  return Math.min(60, 5 * 2 ** attempt);
}

/**
 * One request to Graph: paced, and waited out when Graph says "too fast".
 *
 * `deadline` is when this run must be over. A wait that would run past it is
 * refused HERE rather than halfway through writing a page, so the caller can
 * stop cleanly and the person presses again later.
 */
async function ask(url: string, access: string, deadline: number): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    await paced();
    const res = await fetch(url, { headers: { Authorization: `Bearer ${access}` }, cache: "no-store" });
    if (res.status !== 429 && res.status !== 503) return res;
    const seconds = retryAfterSeconds(res.headers.get("retry-after"), attempt);
    const wait = seconds * 1000;
    if (attempt >= RETRIES || wait > MAX_WAIT_MS || Date.now() + wait > deadline) {
      throw new RateLimited(seconds);
    }
    await sleep(wait);
  }
}

async function graph<T>(access: string, path: string, deadline = Infinity): Promise<T> {
  const res = await ask(path.startsWith("http") ? path : `${GRAPH}${path}`, access, deadline);
  if (!res.ok) {
    const said = await res.text().catch(() => "");
    throw new GraphError(res.status, codeOf(said), said);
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
export async function sectionsOf(
  access: string,
  notebookId: string,
  deadline = Infinity,
): Promise<Section[]> {
  const r = await graph<List<Section>>(
    access,
    `/me/onenote/notebooks/${encodeURIComponent(notebookId)}/sections?$select=id,displayName&$top=100`,
    deadline,
  );
  return r.value ?? [];
}

export type Page = { id: string; title: string; lastModifiedDateTime: string };
/** A section may hold more pages than one answer carries; stop runaway anyway. */
const MAX_PAGE_REQUESTS = 40;

/**
 * Every page of a section, not merely the first hundred.
 *
 * Graph answers in portions and points at the next with `@odata.nextLink`.
 * Asking once and stopping loses everything past the hundredth page SILENTLY
 * — no error, nothing in the report, and the next run does not know it is
 * missing either. So the chain is followed to its end.
 */
export async function pagesOf(
  access: string,
  sectionId: string,
  deadline = Infinity,
): Promise<Page[]> {
  const out: Page[] = [];
  let next: string | null =
    `/me/onenote/sections/${encodeURIComponent(sectionId)}/pages` +
    "?$select=id,title,lastModifiedDateTime&$top=100&$orderby=createdDateTime";

  for (let i = 0; next && i < MAX_PAGE_REQUESTS; i++) {
    const r: List<Page> & { "@odata.nextLink"?: string } = await graph<
      List<Page> & { "@odata.nextLink"?: string }
    >(access, next, deadline);
    out.push(...(r.value ?? []));
    const link = r["@odata.nextLink"];
    // Only ever Microsoft's own address, never one this answer invented.
    next = link && link.startsWith("https://graph.microsoft.com/") ? link : null;
  }
  return out;
}

/** A page's own XHTML, exactly as OneNote stores it. */
export async function pageHtml(access: string, pageId: string, deadline = Infinity): Promise<string> {
  const res = await ask(`${GRAPH}/me/onenote/pages/${encodeURIComponent(pageId)}/content`, access, deadline);
  if (!res.ok) {
    const said = await res.text().catch(() => "");
    throw new GraphError(res.status, codeOf(said), said);
  }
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
  deadline = Infinity,
): Promise<{ bytes: Uint8Array; contentType: string | null } | { tooBig: number }> {
  if (!url.startsWith(GRAPH) && !url.startsWith("https://graph.microsoft.com/")) {
    throw new Error("Unexpected address");
  }
  const res = await ask(url, access, deadline);
  if (!res.ok) {
    const said = await res.text().catch(() => "");
    throw new GraphError(res.status, codeOf(said), said);
  }
  const said = Number(res.headers.get("content-length") ?? 0);
  if (said > MAX_ASSET_BYTES) return { tooBig: said };
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.byteLength > MAX_ASSET_BYTES) return { tooBig: buf.byteLength };
  return { bytes: buf, contentType: res.headers.get("content-type") };
}
