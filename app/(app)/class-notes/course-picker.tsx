"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ChevronDownIcon } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * The notebook (course) picker.
 *
 * It is a <details>, which a browser opens and closes by itself — and that is
 * the trouble: choosing a course navigates without reloading the page, so the
 * element is never built again and the panel stays open over everything,
 * looking stuck. Nothing closes it because nothing told it to.
 *
 * So it is closed on the three things that mean "done": a course was chosen
 * (the address changed), a press landed outside it, or Escape. Each is a
 * separate reason, and a panel that will not go away is worse than one that
 * closes too eagerly.
 *
 * The address is built here rather than handed in: the notebook is rendered on
 * the server, and a function cannot cross from there into a client component —
 * passing one fails the whole page.
 */
export function CoursePicker({
  courses,
  courseId,
  label,
}: {
  courses: { id: string; name: string }[];
  courseId: string;
  label: string;
}) {
  const box = useRef<HTMLDetailsElement | null>(null);
  const path = usePathname();
  const query = useSearchParams();

  // the address changed: a course was chosen, so the panel has done its job
  useEffect(() => {
    if (box.current) box.current.open = false;
  }, [path, query]);

  useEffect(() => {
    const away = (e: MouseEvent) => {
      const el = box.current;
      if (el?.open && !el.contains(e.target as Node)) el.open = false;
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && box.current) box.current.open = false;
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, []);

  return (
    <details ref={box} className="relative shrink-0 self-center">
      <summary className="flex cursor-pointer list-none items-center gap-1 rounded-md px-2 py-1.5 text-sm font-semibold tracking-wide uppercase hover:bg-accent">
        {label} <ChevronDownIcon className="size-4" />
      </summary>
      <div className="absolute left-0 z-20 mt-1 max-h-80 w-64 overflow-y-auto rounded-md border bg-popover p-1 shadow-md">
        {courses.map((c) => (
          <Link
            key={c.id}
            href={`/class-notes?course=${encodeURIComponent(c.id)}`}
            // the same course is not a new address, so nothing above would fire
            onClick={() => {
              if (box.current) box.current.open = false;
            }}
            className={cn(
              "block rounded px-3 py-1.5 text-sm hover:bg-accent",
              c.id === courseId && "bg-accent font-semibold",
            )}
          >
            {c.name}
          </Link>
        ))}
        {!courses.length && <p className="px-3 py-1.5 text-sm text-muted-foreground">No courses yet</p>}
      </div>
    </details>
  );
}
