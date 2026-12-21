import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { PageHeader } from "@/components/ui/page-header";
import { hasPermission } from "@/lib/auth/permissions";
import { PAGE_189, PAGE_189_DEFAULT_BOXES } from "@/lib/class-notes/mushaf-page-189";
import { loadMushafPage } from "@/features/class-notes/mushaf-actions";
import { MushafReader } from "../mushaf-reader";
import { UploadPageScan } from "../upload-page-scan";

/**
 * A page of the muṣḥaf with the class's tafsīr of it — the trial.
 *
 * One page is written out so the shape can be judged before the rest follow.
 * Only 189 has its notes; any other page number is not found rather than an
 * empty frame pretending to be a page.
 */
const PAGES = { 189: PAGE_189 } as const;
const DEFAULT_BOXES = { 189: PAGE_189_DEFAULT_BOXES } as const;

export default async function MushafPage({ params }: { params: Promise<{ page: string }> }) {
  const { page } = await params;
  if (!(await hasPermission("class_notes", "view"))) redirect("/class-notes");

  const n = Number(page);
  const data = PAGES[n as keyof typeof PAGES];
  if (!data) notFound();

  const stored = await loadMushafPage(n);
  // The scan's own geometry wins; the measured default stands in until a page
  // has been given one, so the trial lights its ayahs from the first upload.
  const boxes =
    stored && Object.keys(stored.boxes).length > 0
      ? stored.boxes
      : DEFAULT_BOXES[n as keyof typeof DEFAULT_BOXES];
  const canEdit = await hasPermission("class_notes", "edit");

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Class Notes · TAFSEER"
        title={data.heading}
        backHref="/class-notes"
        description="آیت پر کلک کریں — دائیں مصحف میں اور بائیں اسی آیت کی تفسیر میں ایک ساتھ نشان لگے گا۔"
        actions={canEdit ? <UploadPageScan pageNumber={n} replacing={!!stored} /> : undefined}
      />

      {!stored && (
        <p className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm" dir="rtl">
          <span className="font-nastaliq text-base">
            اس صفحے کا عکس ابھی اپلوڈ نہیں ہوا۔ اپنی مصحف کی اصل تصویر اپلوڈ کریں — وہ اس عوامی ریپو میں کبھی نہیں رکھی جاتی،
            صرف نجی اسٹوریج میں جاتی ہے۔
          </span>
        </p>
      )}

      <MushafReader
        surah={data.surah}
        juz={data.juz}
        pageNumber={data.pageNumber}
        surahNumber={data.surahNumber}
        sections={data.sections}
        boxes={boxes}
        imageUrl={stored?.url ?? null}
        imageWidth={stored?.width ?? 1296}
        imageHeight={stored?.height ?? 2860}
        cropTop={stored?.cropTop ?? 0}
        cropBottom={stored?.cropBottom ?? 0}
      />

      <p className="text-xs text-muted-foreground">
        <Link href="/class-notes" className="text-primary hover:underline">
          Class Notes
        </Link>{" "}
        · صرف لکھے ہوئے نوٹس محفوظ ہیں؛ کوئی آڈیو یا ریکارڈنگ نہیں رکھی جاتی۔
      </p>
    </div>
  );
}
