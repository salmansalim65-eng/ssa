import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { PageHeader } from "@/components/ui/page-header";
import { hasPermission } from "@/lib/auth/permissions";
import { loadTajPage } from "@/features/class-notes/mushaf-actions";
import { TAJ_FIRST_PAGE, TAJ_LABEL, TAJ_LAST_PAGE } from "@/lib/class-notes/taj-edition";
import { MushafReader } from "../../mushaf-reader";

/**
 * A page of the imported Taj printing.
 *
 * It is a separate route from the teacher's own scan because a page NUMBER
 * only means something inside a printing: page 189 of a thirteen-line muṣḥaf
 * and page 189 of this one are different pages of the Qur'ān. The teacher's
 * own page keeps its own address and is not touched.
 *
 * Only this page is read — its scan, its ayahs' boxes, and the words of those
 * ayahs. Nothing of the next page or the rest of the muṣḥaf comes with it.
 */
export const dynamic = "force-dynamic";

function arabicDigits(n: number) {
  return String(n).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
}

export default async function TajMushafPage({ params }: { params: Promise<{ page: string }> }) {
  const { page } = await params;
  if (!(await hasPermission("class_notes", "view"))) redirect("/class-notes");

  const n = Number(page);
  if (!Number.isInteger(n) || n < TAJ_FIRST_PAGE || n > TAJ_LAST_PAGE) notFound();

  const data = await loadTajPage(n);
  if (!data) notFound();

  const first = data.sections.at(0);
  const last = data.sections.at(-1);
  const range =
    first && last
      ? first.key === last.key
        ? `آیت ${arabicDigits(first.ayah)}`
        : `آیات ${arabicDigits(first.ayah)} تا ${arabicDigits(last.ayah)}`
      : "";

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow={`Class Notes · TAFSEER · ${TAJ_LABEL}`}
        title={`${data.surahLabel} | صفحہ ${arabicDigits(n)} | ${range}`}
        backHref="/class-notes/mushaf/taj"
        description="دائیں مصحف میں آیت پر کلک کریں — وہی آیت دونوں طرف سبز ہو گی اور اس کا ترجمہ اوپر کھلے گا۔"
        actions={
          <span className="flex items-center gap-2 text-sm">
            {n > TAJ_FIRST_PAGE && (
              <Link href={`/class-notes/mushaf/taj/${n - 1}`} className="rounded-md border px-2.5 py-1 hover:bg-accent">
                ← پچھلا
              </Link>
            )}
            {n < TAJ_LAST_PAGE && (
              <Link href={`/class-notes/mushaf/taj/${n + 1}`} className="rounded-md border px-2.5 py-1 hover:bg-accent">
                اگلا →
              </Link>
            )}
          </span>
        }
      />

      <MushafReader
        surah={data.surahLabel}
        juz={data.juzLabel}
        pageNumber={n}
        sections={data.sections}
        boxes={data.boxes}
        imageUrl={data.url}
        imageWidth={data.width}
        imageHeight={data.height}
        cropTop={data.cropTop}
        cropBottom={data.cropBottom}
      />

      <p className="text-xs text-muted-foreground" dir="rtl">
        <span className="font-nastaliq">
          ترجمہ: فتح محمد جالندھری۔ تفسیر وہی ہے جو درس میں لکھی جائے — ابھی اس صفحے پر درج نہیں۔
        </span>
      </p>
    </div>
  );
}
