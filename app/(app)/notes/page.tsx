import { PageHeader } from "@/components/ui/page-header";
import { loadNotebook } from "@/features/notes/actions";
import { onenoteStatus } from "@/features/notes/onenote";
import { OnenoteCard } from "./onenote-card";
import { PersonalNotebook } from "./notebook";

/**
 * My Notes — a personal notebook.
 *
 * It belongs to whoever is signed in and to nobody else: there is no
 * permission to grant and nothing to share. An administrator of the company
 * has no more right to these pages than a stranger, which is what makes it
 * somewhere a person will actually keep their own things.
 */
export const metadata = { title: "My Notes" };
export const dynamic = "force-dynamic";
/**
 * The import runs as a server action of this page, and a notebook of hundreds
 * of pictures takes minutes. Without this the platform cuts the run off after
 * its default few seconds, in the middle of a page; the import keeps its own
 * budget well inside this, so the stop is always its own and always clean.
 */
export const maxDuration = 300;

export default async function NotesPage({
  searchParams,
}: {
  searchParams: Promise<{ onenote?: string }>;
}) {
  const [{ sections, pages }, status, sp] = await Promise.all([
    loadNotebook(),
    onenoteStatus(),
    searchParams,
  ]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="My Notes"
        description="Yours alone — nobody else, not even an admin, can see these pages. Sections above, pages on the right."
      />
      <OnenoteCard status={status} said={sp.onenote} />
      <PersonalNotebook sections={sections} pages={pages} />
    </div>
  );
}
