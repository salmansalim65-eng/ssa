import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { PageHeader } from "@/components/ui/page-header";
import { hasPermission } from "@/lib/auth/permissions";
import { importedTajPages, loadTajPage } from "@/features/class-notes/mushaf-actions";
import { TAJ_FIRST_PAGE, TAJ_LABEL, TAJ_LAST_PAGE } from "@/lib/class-notes/taj-edition";
import { mushafBackHref } from "@/lib/class-notes/back-href";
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

export default async function TajMushafPage({
  params,
  searchParams,
}: {
  params: Promise<{ page: string }>;
  searchParams: Promise<{ ayah?: string; class?: string }>;
}) {
  const { page } = await params;
  // A page can be linked at the ayah it is about — /…/255?ayah=17:1 opens with
  // that ayah lit on both sides, instead of opening cold and being hunted for.
  const { ayah, class: fromClass } = await searchParams;
  if (!(await hasPermission("class_notes", "view"))) redirect("/class-notes");

  const n = Number(page);
  if (!Number.isInteger(n) || n < TAJ_FIRST_PAGE || n > TAJ_LAST_PAGE) notFound();

  const data = await loadTajPage(n);
  if (!data) notFound();

  // Previous and next are the pages either side of this one in the PRINTED
  // book — which is what turning a page means — and they are offered only
  // when that page has actually been imported. A muṣḥaf brought in a run at a
  // time has gaps, and an arrow that lands on a page nobody imported is an
  // arrow that leads to "not found"; an arrow that jumps the gap to a page in
  // another sūra is worse, because it looks like it worked.
  const inHand = new Set((await importedTajPages()).map((p) => p.page));
  const prev = inHand.has(n - 1) ? n - 1 : null;
  const next = inHand.has(n + 1) ? n + 1 : null;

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
        // Back goes where the page was opened from: the class whose lesson
        // it belongs to, with that class's tab chosen. Opened from the list of
        // imported pages instead, it goes back to that list, which keeps its
        // own way in.
        backHref={mushafBackHref(fromClass)}
        description="دائیں مصحف میں آیت پر کلک کریں — وہی آیت دونوں طرف سبز ہو گی اور اس کا ترجمہ اوپر کھلے گا۔"
        actions={
          <span className="flex items-center gap-2 text-sm">
            {prev !== null && (
              <Link href={`/class-notes/mushaf/taj/${prev}`} className="font-nastaliq rounded-md border px-2.5 py-1 hover:bg-accent">
                ← پچھلا ({arabicDigits(prev)})
              </Link>
            )}
            {next !== null && (
              <Link href={`/class-notes/mushaf/taj/${next}`} className="font-nastaliq rounded-md border px-2.5 py-1 hover:bg-accent">
                اگلا ({arabicDigits(next)}) →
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
        initialAyah={ayah && /^\d{1,3}:\d{1,3}$/.test(ayah) ? ayah : null}
      />

      <p className="text-xs text-muted-foreground" dir="rtl">
        <span className="font-nastaliq">
          ترجمہ: فتح محمد جالندھری — یہ تفسیر نہیں۔ تفسیر وہی ہے جو کلاس نوٹس میں اسی آیت (مثلاً ۱۷:۱) کے ساتھ لکھی جائے؛ جس آیت
          کی نہ لکھی ہو وہاں «تفسیر ابھی درج نہیں» رہے گا۔
        </span>
      </p>
    </div>
  );
}
