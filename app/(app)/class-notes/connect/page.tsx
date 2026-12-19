import { PlugIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { hasPermission } from "@/lib/auth/permissions";
import { allowedRedirect, oauthKey, unseal } from "@/lib/class-notes/oauth";

export const metadata = { title: "Connect Sara" };
export const dynamic = "force-dynamic";

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/**
 * The OAuth authorization page of the Class Notes MCP server: ChatGPT opens it
 * when someone presses Connect. SSA's sign-in stands in front of it (the
 * middleware brings the person back here with the request intact); the person
 * then allows reading only, or reading and saving written notes. The answer goes
 * back to ChatGPT in this whole window (./answer).
 */
export default async function ConnectPage({ searchParams }: { searchParams: Promise<Search> }) {
  const q = await searchParams;
  const key = oauthKey();
  const clientId = one(q.client_id);
  const redirectUri = one(q.redirect_uri);
  const client = key ? unseal(clientId, "cid", key) : null;
  const problem = !key
    ? "SSA is not set up for this yet."
    : one(q.response_type) !== "code"
      ? "Only the authorization-code sign-in is supported."
      : !client
        ? "This request does not come from a registered ChatGPT connection. Add the MCP server again in ChatGPT."
        : !allowedRedirect(redirectUri) || !client.r.includes(redirectUri)
          ? "This request would send the permission to an address that is not ChatGPT's."
          : !one(q.code_challenge) || (one(q.code_challenge_method) || "S256") !== "S256"
            ? "The request has no PKCE (S256) code challenge."
            : null;
  const [canView, canEdit] = await Promise.all([
    hasPermission("class_notes", "view"),
    hasPermission("class_notes", "edit"),
  ]);
  const wantsWrite = one(q.scope).split(/\s+/).includes("class_notes.write") || !one(q.scope);

  return (
    <div className="mx-auto max-w-xl space-y-4 rounded-lg border bg-card p-6 shadow-xs">
      <div className="flex items-center gap-3">
        <PlugIcon className="size-6 text-primary" />
        <div className="font-semibold">{client?.n ?? "ChatGPT"} wants to connect to SSA Class Notes</div>
      </div>
      {problem ? (
        <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{problem}</p>
      ) : !canView ? (
        <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          You do not have the right to use Class Notes. Ask the administrator.
        </p>
      ) : (
        <form method="post" action="/class-notes/connect/answer" className="space-y-4">
          {(["client_id", "redirect_uri", "state", "code_challenge"] as const).map((n) => (
            <input key={n} type="hidden" name={n} value={one(q[n])} />
          ))}
          <div className="space-y-2 text-sm">
            <p className="font-medium">It will be able to:</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>list the courses and find classes by course, topic, date or words;</li>
              <li>read a class with its topics and notes.</li>
            </ul>
            {canEdit && (
              <label className="flex items-start gap-2 rounded-md border p-3">
                <input type="checkbox" name="allow_write" defaultChecked={wantsWrite} className="mt-1" />
                <span>
                  Also <b>save written notes</b> into an existing class, topic by topic, as a draft — only after you
                  approve them in the chat. You can correct and finalize them in SSA.
                </span>
              </label>
            )}
            <p className="text-muted-foreground">
              It can never make or delete a class, change a final class, or see the rest of SSA. No audio is stored.
              You can stop it at any time on Class Notes › Sara connection.
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="submit" name="decision" value="deny" variant="outline">
              Deny
            </Button>
            <Button type="submit" name="decision" value="allow">
              Allow
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
