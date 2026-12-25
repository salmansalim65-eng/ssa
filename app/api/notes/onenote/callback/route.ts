import { redirect } from "next/navigation";

import { storeOnenoteConnection } from "@/features/notes/onenote";

/**
 * Where Microsoft sends the person back after they sign in.
 *
 * It carries nothing of theirs in the address but a one-time code and the
 * state this server set; the code is exchanged here, on the server, and what
 * is kept is sealed. The person lands back on My Notes with a word about how
 * it went.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const said = url.searchParams.get("error_description") || url.searchParams.get("error");
  if (said) redirect(`/notes?onenote=${encodeURIComponent(said.slice(0, 200))}`);

  const code = url.searchParams.get("code") ?? "";
  const state = url.searchParams.get("state") ?? "";
  if (!code) redirect("/notes?onenote=" + encodeURIComponent("Microsoft سے کوئی جواب نہیں آیا"));

  const problem = await storeOnenoteConnection(code, state);
  redirect(`/notes?onenote=${encodeURIComponent(problem ?? "جڑ گیا")}`);
}
