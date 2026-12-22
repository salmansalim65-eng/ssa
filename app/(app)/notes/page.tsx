import { PageHeader } from "@/components/ui/page-header";
import { loadNotebook } from "@/features/notes/actions";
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

export default async function NotesPage() {
  const { sections, pages } = await loadNotebook();

  return (
    <div className="space-y-4">
      <PageHeader
        title="My Notes"
        description="Sirf aap ke liye — koi aur, admin bhi, ye safhe nahi dekh sakta. Oopar section, daayein safhe."
      />
      <PersonalNotebook sections={sections} pages={pages} />
    </div>
  );
}
