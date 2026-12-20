import { headers } from "next/headers";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { hasPermission } from "@/lib/auth/permissions";
import { formatDate } from "@/lib/format";
import { MCP_PATH, originOf } from "@/lib/class-notes/oauth";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/session";
import { CopyUrl, SaraLinkForm, StopButton } from "./parts";

export const metadata = { title: "Sara connection" };

const when = (iso: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return `${formatDate(iso).replaceAll("-", "/")} ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
};

export default async function ConnectionPage() {
  if (!(await hasPermission("class_notes", "view"))) notFound();
  const url = `${originOf(await headers())}${MCP_PATH}`;
  const user = await requireUser();
  const { data: tokens } = await (await createClient())
    .schema("core")
    .from("class_ai_tokens")
    .select("id, name, can_write, created_at, last_used_at, revoked_at")
    .order("created_at", { ascending: false })
    .limit(50);
  const { data: prefs } = await (await createClient())
    .schema("core")
    .from("class_notes_prefs")
    .select("sara_chat_url")
    .eq("user_id", user.id)
    .maybeSingle();

  return (
    <div className="max-w-3xl space-y-5">
      <PageHeader title="Sara connection" backHref="/class-notes" backLabel="Class Notes" />

      <section className="space-y-3 rounded-lg border bg-card p-4 shadow-xs">
        <h2 className="font-semibold">SSA Class Notes — MCP server</h2>
        <CopyUrl url={url} />
        <ol className="list-decimal space-y-1.5 pl-5 text-sm">
          <li>
            In ChatGPT open <b>Settings › Apps &amp; Connectors</b> (Developer mode on) and choose <b>Create</b> /
            add a custom MCP connector.
          </li>
          <li>
            Name it <b>SSA Class Notes</b>, paste the URL above, and choose <b>OAuth</b> as the authentication.
          </li>
          <li>
            Press <b>Connect</b>. SSA&apos;s own sign-in opens; sign in, then tick <b>Also save written notes</b> and
            press <b>Allow</b>. No password or token is ever typed into the chat.
          </li>
          <li>In Sara&apos;s chat, turn on the SSA Class Notes connector.</li>
        </ol>
        <p className="text-xs text-muted-foreground">
          Sara can only find and read the classes here and save written notes into an existing class as a draft, after
          you approve them. It cannot make or delete a class, change a final class, or reach anything else in SSA. Only
          text is kept; no audio. Connecting does not give Sara the class&apos;s audio by itself: the class must reach
          Sara through the chat (voice or text).
        </p>
      </section>

      <section id="sara-link" className="space-y-2 rounded-lg border bg-card p-4 shadow-xs">
        <h2 className="font-semibold">Sara chat link</h2>
        <p className="text-sm text-muted-foreground">
          Open your private Sara chat in ChatGPT, copy its link from the address bar and paste it here. &quot;Sara se
          baat karein&quot; on a class opens it in a new tab; start the voice there yourself.
        </p>
        <SaraLinkForm initial={(prefs?.sara_chat_url as string | null) ?? ""} />
      </section>

      <section className="rounded-lg border bg-card shadow-xs">
        <h2 className="border-b px-4 py-2.5 font-semibold">Your connections</h2>
        {tokens?.length ? (
          <ul className="divide-y">
            {tokens.map((t) => (
              <li key={t.id as string} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                <div className="min-w-0">
                  <div className="font-medium">{t.name as string}</div>
                  <div className="text-xs text-muted-foreground">
                    Made {when(t.created_at as string)} · Last used {when(t.last_used_at as string | null)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{t.can_write ? "Read + save notes" : "Read only"}</Badge>
                  {t.revoked_at ? (
                    <Badge variant="secondary">Stopped</Badge>
                  ) : (
                    <StopButton id={t.id as string} />
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-3 text-sm text-muted-foreground">Not connected yet.</p>
        )}
      </section>
    </div>
  );
}
