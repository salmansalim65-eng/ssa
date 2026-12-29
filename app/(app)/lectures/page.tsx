import { PageHeader } from "@/components/ui/page-header";
import { loadNotebook } from "@/features/notes/actions";
import { PersonalNotebook } from "../notes/notebook";

export const metadata = { title: "My Lecture" };
export const dynamic = "force-dynamic";

export default async function LecturesPage() {
  const { sections, pages } = await loadNotebook("lecture");
  return (
    <div className="space-y-4">
      <PageHeader
        title="My Lecture"
        description="Private notes for lectures you teach. Use sections for subjects and a page for each lecture."
      />
      <PersonalNotebook sections={sections} pages={pages} kind="lecture" />
    </div>
  );
}
