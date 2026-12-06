import Link from "next/link";

import { cn } from "@/lib/utils";

/**
 * The dashboard summary card: a dark-green title bar with white text over a
 * light body. The `footer` renders below a divider on a light-green band — the
 * total / balance line the card is built around. When `href` is set the whole
 * card is a link and `active` draws a ring so the selected card is obvious while
 * its detail report shows below.
 */
export function SummaryCard({
  title,
  href,
  active,
  children,
  footer,
  className,
}: {
  title: string;
  href?: string;
  active?: boolean;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Grid placement, e.g. a card that spans two columns of the row. */
  className?: string;
}) {
  const inner = (
    <div
      className={cn(
        "flex h-full flex-col overflow-hidden rounded-md border-2 border-ledger-dark bg-card shadow-sm",
        href && "transition-shadow hover:shadow-md",
        active && "ring-2 ring-ledger-dark ring-offset-2 ring-offset-background",
      )}
    >
      <div className="truncate border-b-2 border-ledger-dark bg-ledger-dark px-3 py-1.5 text-center text-xs font-bold uppercase tracking-wide text-white">
        {title}
      </div>
      <div className="flex flex-1 flex-col">
        <div className="px-3 py-2">{children}</div>
        {footer && (
          <div className="mt-auto border-t border-ledger/40 bg-ledger/10 px-3 py-2">{footer}</div>
        )}
      </div>
    </div>
  );

  if (href) {
    return (
      <Link
        href={href}
        className={cn(
          "block rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          className,
        )}
      >
        {inner}
      </Link>
    );
  }
  return className ? <div className={className}>{inner}</div> : inner;
}

/**
 * A value with a small label beneath it — the column unit used inside the cards.
 * `tone` paints the figure: overdue money reads red wherever it appears.
 */
export function StatCol({
  value,
  label,
  align = "left",
  tone,
}: {
  value: string;
  label: string;
  align?: "left" | "center" | "right";
  tone?: "destructive";
}) {
  return (
    <div className={cn("min-w-0", align === "center" && "text-center", align === "right" && "text-right")}>
      <div
        className={cn(
          "truncate text-base font-semibold tabular-nums",
          tone === "destructive" ? "text-destructive" : "text-foreground",
        )}
      >
        {value}
      </div>
      <div className="truncate text-[0.68rem] uppercase tracking-wide text-muted-foreground">{label}</div>
    </div>
  );
}

/**
 * The ruled name-and-figures list every card's body is built from.
 *
 * The cards used to be loose rows of flex columns, which left two money
 * figures side by side with nothing between them and let a long name push the
 * numbers out of line. One table, with a ruled header and a line down each
 * column, makes a card readable at a glance and makes every card read the same.
 *
 * `columns` is the header: the first is left-aligned (the name), the rest are
 * right-aligned figures. A row's cells line up with them one for one.
 */
export function CardTable({
  columns,
  rows,
  dense,
}: {
  columns: string[];
  rows: { key: string; cells: React.ReactNode[] }[];
  /** Tighter rows, for a card with many of them. */
  dense?: boolean;
}) {
  const pad = dense ? "py-0.5" : "py-1";
  return (
    <table className="w-full table-auto border-collapse text-sm">
      <thead>
        <tr className="border-b border-border">
          {columns.map((c, i) => (
            <th
              key={c || i}
              className={cn(
                "pb-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground",
                // The name column takes whatever is left and the figures size
                // to their content: `w-full max-w-0` is what makes a table cell
                // actually shrink and ellipsize. Without it the name grows to
                // fit and pushes the figures off the edge of the card, which is
                // what was clipping "Rs 3,000,000" down to "Rs 3,000,".
                i === 0 ? "w-full max-w-0 pr-2 text-left" : "w-px whitespace-nowrap px-2 text-right",
                i > 0 && "border-l border-border",
                i === columns.length - 1 && i > 0 && "pr-0 pl-2",
              )}
            >
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-border/60">
        {rows.map((r) => (
          <tr key={r.key}>
            {r.cells.map((cell, i) => (
              <td
                key={i}
                className={cn(
                  pad,
                  i === 0
                    ? "w-full max-w-0 truncate pr-2 text-muted-foreground"
                    : "w-px whitespace-nowrap px-2 text-right font-mono font-medium tabular-nums",
                  i > 0 && "border-l border-border",
                  i === r.cells.length - 1 && i > 0 && "pr-0 pl-2",
                )}
              >
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * A row of StatCols with a line between each — the three-figure head the rent
 * cards and the expense float card carry.
 */
export function StatRow({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid auto-cols-fr grid-flow-col divide-x divide-border [&>*]:px-2 [&>*:first-child]:pl-0 [&>*:last-child]:pr-0">
      {children}
    </div>
  );
}
