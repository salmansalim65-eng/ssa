"use server";

import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";

import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { originOf } from "@/lib/class-notes/oauth";
import { sealKey, sealToken, unsealToken } from "@/lib/notes/seal";
import {
  consentUrl,
  exchangeCode,
  microsoftOn,
  notebooks as graphNotebooks,
  pageHtml,
  pagesOf,
  RateLimited,
  isLockedSection,
  refreshAccess,
  resourceBytes,
  sectionsOf,
  whoAmI,
  type Notebook,
} from "@/lib/notes/onenote";
import { droppedNote, pageText, type Asset } from "@/lib/notes/onenote-text";
import { BUCKET } from "@/lib/notes/file-store";
import { planPages, tally, type Existing, type Incoming } from "@/lib/notes/import-plan";

/*
 * Copying a personal OneNote notebook into My Notes.
 *
 * Everything here is the signed-in person's own: their Microsoft account,
 * their notebook, their pages. Nothing is company-wide, nothing is shared, and
 * the connection is read-only — see lib/notes/onenote.ts for the scopes.
 */

const STATE_COOKIE = "ssa_onenote_state";
const SOURCE = "onenote";

/**
 * How long one press of the button may work for.
 *
 * A notebook of hundreds of pages and pictures cannot come in under one
 * request, and Microsoft's own limit makes that certain. So the run is given a
 * budget and stops CLEANLY when it is spent: everything fetched so far is
 * already written, and the next press carries on from there. It is short of
 * the function's own ceiling, so the stop is ours and not the platform killing
 * the run in the middle of a page.
 */
const BUDGET_MS = 230_000;

async function ctx() {
  const user = await requireUser();
  return { user, core: (await createClient()).schema("core") };
}

type Row = {
  account: string | null;
  notebook_id: string | null;
  notebook_name: string | null;
  secret: string | null;
  last_import_at: string | null;
  last_error: string | null;
};

export type OnenoteStatus = {
  /** The app registration is in place (the two environment variables). */
  configured: boolean;
  /** The database has the columns and the table this needs. */
  schemaReady: boolean;
  connected: boolean;
  account: string | null;
  notebookId: string | null;
  notebookName: string | null;
  lastImportAt: string | null;
  lastError: string | null;
};

export async function onenoteStatus(): Promise<OnenoteStatus> {
  const base: OnenoteStatus = {
    configured: microsoftOn(),
    schemaReady: true,
    connected: false,
    account: null,
    notebookId: null,
    notebookName: null,
    lastImportAt: null,
    lastError: null,
  };
  try {
    const { user, core } = await ctx();
    const { data, error } = await core
      .from("note_onenote")
      .select("account, notebook_id, notebook_name, secret, last_import_at, last_error")
      .eq("user_id", user.id)
      .maybeSingle();
    // The table arrives with migration 0165. Until that is applied the card
    // says what is missing instead of throwing a page away.
    if (error) return { ...base, schemaReady: false };
    const row = data as Row | null;
    return {
      ...base,
      connected: Boolean(row?.secret),
      account: row?.account ?? null,
      notebookId: row?.notebook_id ?? null,
      notebookName: row?.notebook_name ?? null,
      lastImportAt: row?.last_import_at ?? null,
      lastError: row?.last_error ?? null,
    };
  } catch {
    return { ...base, schemaReady: false };
  }
}

async function origin() {
  return originOf(await headers());
}

/** Where to send the person to sign in to their own Microsoft account. */
export async function onenoteConsentUrl(): Promise<{ url?: string; error?: string }> {
  await requireUser();
  if (!microsoftOn()) return { error: "The Microsoft app registration is not set up yet" };
  const state = crypto.randomUUID();
  (await cookies()).set(STATE_COOKIE, state, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  return { url: consentUrl(await origin(), state) };
}

/**
 * Finish the sign in. Called by the callback route, never by the browser.
 *
 * The state cookie is checked first: a code that arrives without the cookie
 * this server set is not the answer to a request this person made.
 */
export async function storeOnenoteConnection(code: string, state: string): Promise<string | null> {
  const jar = await cookies();
  const expected = jar.get(STATE_COOKIE)?.value;
  jar.delete(STATE_COOKIE);
  if (!expected || expected !== state) return "This request does not look like it came from this browser";

  const key = sealKey();
  if (!key) return "The server has no sealing key";

  try {
    const { user, core } = await ctx();
    const { access, refresh } = await exchangeCode(code, await origin());
    if (!refresh) return "Microsoft did not grant permission to sign in again";
    const account = await whoAmI(access).catch(() => "");
    const { error } = await core.from("note_onenote").upsert(
      {
        user_id: user.id,
        account: account || null,
        secret: sealToken(refresh, key),
        connected_at: new Date().toISOString(),
        last_error: null,
      },
      { onConflict: "user_id" },
    );
    if (error) return error.message;
    revalidatePath("/notes");
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

export async function disconnectOnenote(): Promise<{ error?: string }> {
  const { user, core } = await ctx();
  const { error } = await core.from("note_onenote").delete().eq("user_id", user.id);
  if (error) return { error: error.message };
  revalidatePath("/notes");
  return {};
}

/** An access token for this person, from the sealed refresh token. */
async function accessFor(): Promise<{ access?: string; error?: string }> {
  const key = sealKey();
  if (!key) return { error: "The server has no sealing key" };
  const { user, core } = await ctx();
  const { data } = await core.from("note_onenote").select("secret").eq("user_id", user.id).maybeSingle();
  const sealed = (data as { secret: string | null } | null)?.secret;
  const refresh = sealed ? unsealToken(sealed, key) : null;
  if (!refresh) return { error: "Not connected to Microsoft" };
  try {
    const { access, refresh: rolled } = await refreshAccess(refresh);
    // Microsoft rolls the refresh token; keep the new one or the next import
    // would ask the person to sign in again.
    if (rolled && rolled !== refresh) {
      await core.from("note_onenote").update({ secret: sealToken(rolled, key) }).eq("user_id", user.id);
    }
    return { access };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function onenoteNotebooks(): Promise<{ notebooks?: Notebook[]; error?: string }> {
  const { access, error } = await accessFor();
  if (!access) return { error };
  try {
    return { notebooks: await graphNotebooks(access) };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function chooseNotebook(id: string, name: string): Promise<{ error?: string }> {
  const { user, core } = await ctx();
  const { error } = await core
    .from("note_onenote")
    .update({ notebook_id: id, notebook_name: name })
    .eq("user_id", user.id);
  if (error) return { error: error.message };
  revalidatePath("/notes");
  return {};
}

/**
 * Bring one page's pictures and clipped files across.
 *
 * Each is fetched with the person's own token and put in their own folder in
 * private storage. A resource already stored is not stored again: the same
 * page imported twice does not grow a second copy of its passport scan.
 * Anything too big is skipped and SAID, not silently dropped.
 */
async function storeAssets(
  core: Awaited<ReturnType<typeof ctx>>["core"],
  storage: Awaited<ReturnType<typeof createClient>>["storage"],
  userId: string,
  pageId: string,
  access: string,
  assets: readonly Asset[],
  tooBig: string[],
  deadline: number,
): Promise<number> {
  if (assets.length === 0) return 0;

  const { data: have } = await core
    .from("note_files")
    .select("source_id")
    .eq("user_id", userId)
    .eq("page_id", pageId)
    .eq("source", SOURCE);
  const already = new Set(((have ?? []) as { source_id: string | null }[]).map((r) => r.source_id));

  let position = already.size;
  let stored = 0;
  for (const asset of assets) {
    if (already.has(asset.resourceId)) continue;
    const got = await resourceBytes(access, asset.url, deadline);
    if ("tooBig" in got) {
      tooBig.push(`${asset.name} — ${Math.round(got.tooBig / (1024 * 1024))} MB, too large`);
      continue;
    }
    const safe = asset.name.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "file";
    const path = `${userId}/${pageId}/${asset.resourceId.replace(/[^\w-]+/g, "")}-${safe}`;
    const type = got.contentType || asset.contentType || "application/octet-stream";
    const { error: upErr } = await storage
      .from(BUCKET)
      .upload(path, got.bytes, { contentType: type, upsert: true });
    if (upErr) throw new Error(upErr.message);
    const { error } = await core.from("note_files").insert({
      page_id: pageId,
      user_id: userId,
      path,
      name: asset.name.slice(0, 300),
      content_type: type,
      size_bytes: got.bytes.byteLength,
      kind: asset.kind,
      source: SOURCE,
      source_id: asset.resourceId,
      position: position++,
    });
    // Another run of the import has just stored this same file on this same
    // page. Its row points at this very path, so the bytes must stay.
    if (error?.code === "23505") continue;
    if (error) {
      await storage.from(BUCKET).remove([path]);
      throw new Error(error.message);
    }
    stored += 1;
  }
  return stored;
}

export type ImportReport = {
  error?: string;
  sections: number;
  created: number;
  updated: number;
  unchanged: number;
  kept: number;
  /** Pictures and clipped files stored under their pages. */
  files: number;
  /** True when the run stopped on purpose, with work still to do. */
  paused: boolean;
  /** Roughly how long to wait before pressing again, when Microsoft asked. */
  resumeAfterSeconds?: number;
  /** Sections the person has locked with a password in OneNote. */
  locked: string[];
  /** What could not be carried across, said per page that had any. */
  left: string[];
};

/**
 * Copy the chosen notebook in.
 *
 * Read-only on the Microsoft side; on this side it writes only the signed-in
 * person's own rows, and only ever leaves a page it did not bring itself.
 */
export async function importFromOnenote(): Promise<ImportReport> {
  const empty: ImportReport = {
    sections: 0, created: 0, updated: 0, unchanged: 0, kept: 0, files: 0,
    paused: false, locked: [], left: [],
  };
  const { user, core } = await ctx();
  const storage = (await createClient()).storage;

  const { data: conn } = await core
    .from("note_onenote")
    .select("notebook_id, notebook_name")
    .eq("user_id", user.id)
    .maybeSingle();
  const notebookId = (conn as { notebook_id: string | null } | null)?.notebook_id;
  if (!notebookId) return { ...empty, error: "Choose a notebook first" };

  const { access, error: tokenErr } = await accessFor();
  if (!access) return { ...empty, error: tokenErr };

  const report: ImportReport = { ...empty, locked: [], left: [] };
  const deadline = Date.now() + BUDGET_MS;
  /** Thrown to climb out of the loops when the run is over for now. */
  class Pause extends Error {}

  try {
    const sections = await sectionsOf(access, notebookId, deadline);

    // Where the imported sections already are, so the same OneNote section
    // lands in the same tab rather than making a new one each time.
    const { data: mineRows } = await core
      .from("note_sections")
      .select("id, name, position, source_id")
      .eq("user_id", user.id)
      .eq("source", SOURCE);
    const bySource = new Map(
      ((mineRows ?? []) as { id: string; source_id: string }[]).map((r) => [r.source_id, r.id]),
    );
    const { count } = await core
      .from("note_sections")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id);
    let nextPosition = count ?? 0;

    for (const section of sections) {
      // The section is READ before a tab is made for it. A section the person
      // has locked with a password cannot be read at all, and a tab made for
      // one would sit in My Notes for ever, empty, pretending its notes had
      // arrived. Reading first means a locked section leaves nothing behind.
      if (Date.now() > deadline) throw new Pause();
      let pages;
      try {
        pages = await pagesOf(access, section.id, deadline);
      } catch (e) {
        // Locked in OneNote: that section stays there, and the rest of the
        // notebook still comes in. Anything else is a real failure and stops
        // the import, because carrying on past one would quietly lose notes.
        if (isLockedSection(e)) {
          report.locked.push(section.displayName || "(unnamed section)");
          // An earlier run made a tab for this section before it tried to read
          // it, and then stopped. That tab has nothing in it and never can
          // have, so it is taken away rather than left looking like notes that
          // arrived. Only ever an EMPTY tab this import itself made.
          const stale = bySource.get(section.id);
          if (stale) {
            const { count: has } = await core
              .from("note_pages")
              .select("id", { count: "exact", head: true })
              .eq("user_id", user.id)
              .eq("section_id", stale);
            if ((has ?? 0) === 0) {
              await core
                .from("note_sections")
                .delete()
                .eq("user_id", user.id)
                .eq("id", stale)
                .eq("source", SOURCE);
              bySource.delete(section.id);
            }
          }
          continue;
        }
        throw e;
      }

      let sectionId = bySource.get(section.id);
      if (!sectionId) {
        const { data, error } = await core
          .from("note_sections")
          .insert({
            user_id: user.id,
            name: section.displayName.slice(0, 120) || "OneNote",
            position: nextPosition++,
            source: SOURCE,
            source_id: section.id,
          })
          .select("id")
          .single();
        if (error) throw new Error(error.message);
        sectionId = data.id as string;
      }

      const incoming: Incoming[] = pages.map((p) => ({
        sourceId: p.id,
        title: (p.title || "Untitled").slice(0, 300),
        changedAt: p.lastModifiedDateTime,
      }));

      const { data: hereRows } = await core
        .from("note_pages")
        .select("id, source_id, body, imported_body, source_changed_at, position")
        .eq("user_id", user.id)
        .eq("section_id", sectionId)
        .eq("source", SOURCE);
      const rows = (hereRows ?? []) as {
        id: string;
        source_id: string;
        body: string;
        imported_body: string | null;
        source_changed_at: string | null;
      }[];

      // Which of them already carry a picture or a file. A page with neither
      // those NOR any words is looked at again: it may be one whose pictures
      // never arrived because an earlier run stopped between the two.
      const withFiles = new Set<string>();
      if (rows.length > 0) {
        const { data: fileRows } = await core
          .from("note_files")
          .select("page_id")
          .eq("user_id", user.id)
          .in(
            "page_id",
            rows.map((r) => r.id),
          );
        for (const f of (fileRows ?? []) as { page_id: string }[]) withFiles.add(f.page_id);
      }

      const existing: Existing[] = rows.map((r) => ({
        id: r.id,
        sourceId: r.source_id,
        body: r.body,
        importedBody: r.imported_body,
        changedAt: r.source_changed_at,
        looksUnfinished: (r.body ?? "").trim() === "" && !withFiles.has(r.id),
      }));

      const decisions = planPages(existing, incoming);
      let position = existing.length;

      for (const d of decisions) {
        if (d.verb === "unchanged" || d.verb === "kept") continue;
        if (Date.now() > deadline) throw new Pause();
        const html = await pageHtml(access, d.page.sourceId, deadline);
        const { text, dropped, assets } = pageText(html);
        const note = droppedNote(dropped);
        if (note) report.left.push(`${d.page.title} — ${note}`);
        const now = new Date().toISOString();
        let writtenPageId = d.verb === "create" ? "" : d.id;
        if (d.verb === "create") {
          const { error } = await core.from("note_pages").insert({
            user_id: user.id,
            section_id: sectionId,
            title: d.page.title,
            body: text,
            imported_body: text,
            imported_at: now,
            source: SOURCE,
            source_id: d.page.sourceId,
            // Stamped only once the pictures are in too (below). Until then
            // the page is openly unfinished, so a run that stops here is
            // picked up by the next one instead of being called "unchanged".
            source_changed_at: null,
            position: position++,
          });
          if (error) throw new Error(error.message);
          const { data: made } = await core
            .from("note_pages")
            .select("id")
            .eq("user_id", user.id)
            .eq("source", SOURCE)
            .eq("source_id", d.page.sourceId)
            .maybeSingle();
          writtenPageId = (made as { id: string } | null)?.id ?? "";
        } else {
          const { error } = await core
            .from("note_pages")
            .update({
              title: d.page.title,
              body: text,
              imported_body: text,
              imported_at: now,
              source_changed_at: null,
            })
            .eq("id", d.id)
            .eq("user_id", user.id);
          if (error) throw new Error(error.message);
        }

        if (writtenPageId) {
          const tooBig: string[] = [];
          report.files += await storeAssets(
            core,
            storage,
            user.id,
            writtenPageId,
            access,
            assets,
            tooBig,
            deadline,
          );
          for (const line of tooBig) report.left.push(`${d.page.title} — ${line}`);

          // Everything of this page is now in — words, pictures, files — so
          // only now is it stamped as done. A run that stopped before this
          // line leaves the page unstamped, and the next run finishes it.
          await core
            .from("note_pages")
            .update({ source_changed_at: d.page.changedAt })
            .eq("id", writtenPageId)
            .eq("user_id", user.id);
        }
      }

      report.sections += 1;
      const t = tally(decisions);
      report.created += t.created;
      report.updated += t.updated;
      report.unchanged += t.unchanged;
      report.kept += t.kept;
    }

    await core
      .from("note_onenote")
      .update({ last_import_at: new Date().toISOString(), last_error: null })
      .eq("user_id", user.id);
    revalidatePath("/notes");
    return report;
  } catch (e) {
    // A pause is not a failure. Everything fetched is already written, so the
    // run is handed back with what it got and the person presses again.
    if (e instanceof Pause || e instanceof RateLimited) {
      report.paused = true;
      if (e instanceof RateLimited) report.resumeAfterSeconds = e.retryAfterSeconds;
      await core
        .from("note_onenote")
        .update({ last_import_at: new Date().toISOString(), last_error: null })
        .eq("user_id", user.id);
      revalidatePath("/notes");
      return report;
    }
    const message = (e as Error).message;
    await core.from("note_onenote").update({ last_error: message.slice(0, 500) }).eq("user_id", user.id);
    return { ...report, error: message };
  }
}
