import { redirect } from "next/navigation";

import { storeOnenoteConnection } from "@/features/notes/onenote";
import { backToNotes } from "@/lib/notes/onenote-callback";

/**
 * Where Microsoft sends the person back after they sign in.
 *
 * It carries nothing of theirs in the address but a one-time code and the
 * state this server set; the code is exchanged here, on the server, and what
 * is kept is sealed. The person lands back on My Notes — in the whole window,
 * which is where the sign in was opened — with a word about how it went.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const said = url.searchParams.get("error_description") || url.searchParams.get("error");
  if (said) redirect(backToNotes(said));

  const code = url.searchParams.get("code") ?? "";
  const state = url.searchParams.get("state") ?? "";
  if (!code) redirect(backToNotes("Microsoft سے کوئی جواب نہیں آیا"));

  const problem = await storeOnenoteConnection(code, state);
  redirect(backToNotes(problem ?? "جڑ گیا"));
}
