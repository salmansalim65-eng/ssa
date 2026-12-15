/**
 * Dubai service charges, quarter by quarter.
 *
 * An owners' association bills a unit once a quarter for the upkeep of the
 * building, at a rate per square foot set each year. The master carries the
 * rate and the area; the quarter's charge is a quarter of the year's.
 *
 * The rate is stored to two decimals while the association bills a fixed
 * figure, so a generated quarter can sit a few fils either side of the paper
 * invoice — 607 CRESCENT's AED 1,737.24 against Mollak's 1,736.85. That is why
 * a generated line stays editable: the number the association billed wins.
 */

/** A calendar quarter, 1–4. */
export type Quarter = 1 | 2 | 3 | 4;

export const QUARTERS: readonly Quarter[] = [1, 2, 3, 4];

export function isQuarter(n: number): n is Quarter {
  return n === 1 || n === 2 || n === 3 || n === 4;
}

/** The quarter a date falls in. */
export function quarterOf(iso: string): Quarter {
  const month = Number(iso.slice(5, 7));
  const q = Math.floor((month - 1) / 3) + 1;
  return (isQuarter(q) ? q : 1) as Quarter;
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

/** The first and last day of a calendar quarter, inclusive. */
export function quarterPeriod(year: number, quarter: Quarter): { from: string; to: string } {
  const firstMonth = (quarter - 1) * 3 + 1;
  const lastMonth = firstMonth + 2;
  // Day 0 of the month after is the last day of the month, leap years included.
  const lastDay = new Date(Date.UTC(year, lastMonth, 0)).getUTCDate();
  return {
    from: `${year}-${pad(firstMonth)}-01`,
    to: `${year}-${pad(lastMonth)}-${pad(lastDay)}`,
  };
}

/** "Q1 2027" — how a quarter reads on a voucher and in a remark. */
export function quarterLabel(year: number, quarter: Quarter): string {
  return `Q${quarter} ${year}`;
}

/** What a unit is charged for one quarter: a quarter of the year's charge. */
export function quarterlyCharge(areaSqft: number, ratePerSqft: number): number {
  const annual = (Number(areaSqft) || 0) * (Number(ratePerSqft) || 0);
  return Math.round((annual / 4) * 100) / 100;
}

/**
 * Has this quarter already been settled?
 *
 * `paidTo` is how far a property's charges are settled — for Dubai, the end of
 * 2026, which the holiday-home agent paid. A quarter that ends on or before it
 * is not raised again, so generating 2026 after the fact cannot double-charge.
 */
export function quarterIsSettled(
  year: number,
  quarter: Quarter,
  paidTo: string | null | undefined,
): boolean {
  if (!paidTo) return false;
  return quarterPeriod(year, quarter).to <= paidTo;
}

/** The first quarter a property still has to be charged for. */
export function firstUnsettledQuarter(paidTo: string | null | undefined): { year: number; quarter: Quarter } {
  if (!paidTo) {
    const now = new Date().toISOString().slice(0, 10);
    return { year: Number(now.slice(0, 4)), quarter: quarterOf(now) };
  }
  const year = Number(paidTo.slice(0, 4));
  const q = quarterOf(paidTo);
  // Settled to the end of its quarter → the next one; mid-quarter → that one.
  const settledWholeQuarter = quarterPeriod(year, q).to <= paidTo;
  if (!settledWholeQuarter) return { year, quarter: q };
  return q === 4 ? { year: year + 1, quarter: 1 } : { year, quarter: (q + 1) as Quarter };
}

/** One property as the generator reads it. */
export type ServiceChargeProperty = {
  assetId: string;
  assetName: string;
  costCenterId: string | null;
  areaSqft: number;
  ratePerSqft: number;
  paidTo: string | null;
};

/** One generated line, ready to drop into the voucher's grid. */
export type ServiceChargeLine = {
  costCenterId: string;
  amount: number;
  periodFrom: string;
  periodTill: string;
  remarks: string;
};

/**
 * The lines for one quarter: every property that has a cost centre, a charge
 * and an unsettled quarter. The remark carries the sum shown, so anybody
 * checking the voucher against the association's invoice can see where the
 * figure came from without opening the property.
 */
export function generateQuarterLines(
  properties: ServiceChargeProperty[],
  year: number,
  quarter: Quarter,
): { lines: ServiceChargeLine[]; skipped: { assetName: string; reason: string }[] } {
  const { from, to } = quarterPeriod(year, quarter);
  const label = quarterLabel(year, quarter);
  const lines: ServiceChargeLine[] = [];
  const skipped: { assetName: string; reason: string }[] = [];

  for (const p of properties) {
    if (!p.costCenterId) {
      skipped.push({ assetName: p.assetName, reason: "no cost centre" });
      continue;
    }
    if (quarterIsSettled(year, quarter, p.paidTo)) {
      skipped.push({ assetName: p.assetName, reason: `settled to ${p.paidTo}` });
      continue;
    }
    const amount = quarterlyCharge(p.areaSqft, p.ratePerSqft);
    if (amount <= 0) {
      skipped.push({ assetName: p.assetName, reason: "no rate on the property" });
      continue;
    }
    lines.push({
      costCenterId: p.costCenterId,
      amount,
      periodFrom: from,
      periodTill: to,
      remarks: `${label} service charge · ${p.areaSqft} sqft @ ${p.ratePerSqft}`,
    });
  }

  return { lines, skipped };
}

/**
 * The two accounts a service charge posts to, resolved by name.
 *
 * Names, not ids, for the same reason the Expense KHI float resolves by name:
 * an id pasted into source survives no database restore and would then be
 * silently wrong. Renaming an account is how these get pointed somewhere else.
 *
 * The charge is an expense and what is owed on it is a provision — the shape
 * Pakistan's rent tax already uses (INCOME TAX (RENT PK) against PROVISION
 * INCOME TAX (RENT PK)). A missing name yields null, so the form can say the
 * accounts are not set up rather than silently pick a plausible wrong one.
 */
export const SERVICE_CHARGE_EXPENSE_ACCOUNT = "SERVICE CHARGES DXB";
export const SERVICE_CHARGE_PROVISION_ACCOUNT = "PROVISION SERVICE CHARGES DXB";

export function resolveServiceChargeAccounts(
  accounts: { id: string; account_name: string | null }[],
): { expenseId: string | null; provisionId: string | null } {
  const byName = (wanted: string) =>
    accounts.find(
      (a) => (a.account_name ?? "").trim().replace(/\s+/g, " ").toLowerCase() === wanted.toLowerCase(),
    )?.id ?? null;
  return {
    expenseId: byName(SERVICE_CHARGE_EXPENSE_ACCOUNT),
    provisionId: byName(SERVICE_CHARGE_PROVISION_ACCOUNT),
  };
}
