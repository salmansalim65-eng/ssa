import type { AccountOption } from "@/components/vouchers/account-combobox";

/**
 * A chart-of-accounts row as the sale pages select it. Only the asset side is
 * ever passed in: the caller filters on `account_type = 'asset'` first.
 */
export type FixedAssetChartRow = {
  id: string;
  account_name: string;
  parent_id: string | null;
  is_group: boolean;
  is_bank?: boolean | null;
  is_cash?: boolean | null;
};

/** The group the fixed-asset tree hangs from, however it has been spelled. */
const FIXED_ASSETS_GROUP = "fixedassets";

function key(name: string) {
  return name.toLowerCase().replace(/[^a-z]/g, "");
}

/**
 * Every account a fixed asset can be SOLD out of: the postable leaves under
 * the FIXED ASSETS group — properties, vehicles and investments alike.
 *
 * The picker used to be fed from the Asset Register, which holds property
 * only, so a vehicle bought through a purchase voucher could never be sold
 * again. The chart is the one place that knows about every fixed asset,
 * whether or not the register has a row for it.
 *
 * Where no group is named FIXED ASSETS — a chart built some other way — the
 * fallback is every postable asset account that is neither bank nor cash:
 * wider than it should be, but it never leaves an asset out.
 */
export function fixedAssetAccounts(rows: FixedAssetChartRow[]): AccountOption[] {
  const root = rows.find((r) => r.is_group && key(r.account_name) === FIXED_ASSETS_GROUP);
  let chosen: FixedAssetChartRow[];

  if (root) {
    const childrenOf = new Map<string, FixedAssetChartRow[]>();
    for (const r of rows) {
      if (!r.parent_id) continue;
      const list = childrenOf.get(r.parent_id);
      if (list) list.push(r);
      else childrenOf.set(r.parent_id, [r]);
    }
    chosen = [];
    // Breadth-first, with a seen set so a cycle in parent_id cannot hang the page.
    const seen = new Set<string>([root.id]);
    const queue: FixedAssetChartRow[] = [root];
    while (queue.length > 0) {
      const node = queue.shift()!;
      for (const child of childrenOf.get(node.id) ?? []) {
        if (seen.has(child.id)) continue;
        seen.add(child.id);
        if (child.is_group) queue.push(child);
        else chosen.push(child);
      }
    }
  } else {
    chosen = rows.filter((r) => !r.is_group && !r.is_bank && !r.is_cash);
  }

  return chosen
    .map((r) => ({ id: r.id, account_name: r.account_name.trim() }))
    .sort((a, b) => a.account_name.localeCompare(b.account_name));
}
