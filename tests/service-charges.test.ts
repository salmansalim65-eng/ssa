import { describe, expect, it } from "vitest";

import {
  firstUnsettledQuarter,
  generateQuarterLines,
  quarterIsSettled,
  quarterLabel,
  quarterOf,
  quarterPeriod,
  quarterlyCharge,
  resolveServiceChargeAccounts,
  type ServiceChargeProperty,
} from "@/lib/assets/service-charges";

describe("quarterPeriod", () => {
  it("covers the calendar quarters end to end", () => {
    expect(quarterPeriod(2027, 1)).toEqual({ from: "2027-01-01", to: "2027-03-31" });
    expect(quarterPeriod(2027, 2)).toEqual({ from: "2027-04-01", to: "2027-06-30" });
    expect(quarterPeriod(2027, 3)).toEqual({ from: "2027-07-01", to: "2027-09-30" });
    expect(quarterPeriod(2027, 4)).toEqual({ from: "2027-10-01", to: "2027-12-31" });
  });

  it("gets February right in a leap year", () => {
    expect(quarterPeriod(2028, 1).to).toBe("2028-03-31");
    expect(quarterPeriod(2027, 1).from).toBe("2027-01-01");
  });

  it("reads a date's own quarter", () => {
    expect(quarterOf("2026-12-15")).toBe(4);
    expect(quarterOf("2027-01-01")).toBe(1);
    expect(quarterOf("2027-06-30")).toBe(2);
    expect(quarterOf("2027-07-01")).toBe(3);
  });

  it("labels a quarter the way a voucher reads it", () => {
    expect(quarterLabel(2027, 1)).toBe("Q1 2027");
  });
});

describe("quarterlyCharge", () => {
  // All nine Dubai units, against the sum Mollak actually billed for 2026. The
  // rate is held to four decimals precisely so these land: at two it was out by
  // 1.41 a quarter across the nine, which is what the provision would be wrong
  // by. Two of the nine still round a single fils high, which is the floor of
  // what a per-foot rate can do and what makes a generated line editable.
  it("lands on what the association actually bills", () => {
    expect(quarterlyCharge(491, 10.4405)).toBe(1281.57); // 106 AYYAN
    expect(quarterlyCharge(489, 10.4987)).toBe(1283.47); // 206 AYYAN
    expect(quarterlyCharge(525, 15.4087)).toBe(2022.39); // 213 SHAMAL
    expect(quarterlyCharge(472, 14.0087)).toBe(1653.03); // 214 ROSE-1
    expect(quarterlyCharge(485, 10.2873)).toBe(1247.34); // 218 X-17
    expect(quarterlyCharge(454, 13.9808)).toBe(1586.82); // 305 EMIRATES GARDEN
    expect(quarterlyCharge(803, 9.2804)).toBe(1863.04); // G09 SEASON
  });

  it("is within a fils where a per-foot rate cannot land exactly", () => {
    expect(quarterlyCharge(1390, 14.1787)).toBe(4927.1); // 501 — Mollak 4,927.09
    expect(quarterlyCharge(496, 14.0069)).toBe(1736.86); // 607 — Mollak 1,736.85
  });

  it("keeps the nine within a fils of the quarter Mollak bills in total", () => {
    const UNITS: [number, number][] = [
      [491, 10.4405], [489, 10.4987], [525, 15.4087], [472, 14.0087], [485, 10.2873],
      [454, 13.9808], [1390, 14.1787], [496, 14.0069], [803, 9.2804],
    ];
    const generated = UNITS.reduce((sum, [area, rate]) => sum + quarterlyCharge(area, rate), 0);
    const billed = 17601.6;
    // Rounded before comparing: nine floating-point sums leave a tail that has
    // nothing to do with the figure being tested.
    const off = Math.round(Math.abs(generated - billed) * 100) / 100;
    expect(off).toBeLessThanOrEqual(0.02);
  });

  it("is nothing without an area or a rate", () => {
    expect(quarterlyCharge(0, 13.98)).toBe(0);
    expect(quarterlyCharge(454, 0)).toBe(0);
  });
});

describe("what is already settled", () => {
  const PAID_TO = "2026-12-31"; // the agent paid Dubai to the end of 2026

  it("leaves a settled quarter alone and raises the next", () => {
    expect(quarterIsSettled(2026, 4, PAID_TO)).toBe(true);
    expect(quarterIsSettled(2026, 1, PAID_TO)).toBe(true);
    expect(quarterIsSettled(2027, 1, PAID_TO)).toBe(false);
  });

  it("starts a property with no settled date from today's quarter", () => {
    expect(quarterIsSettled(2027, 1, null)).toBe(false);
    const now = new Date().toISOString().slice(0, 10);
    expect(firstUnsettledQuarter(null)).toEqual({
      year: Number(now.slice(0, 4)),
      quarter: quarterOf(now),
    });
  });

  it("rolls into the next year when the year is settled", () => {
    expect(firstUnsettledQuarter("2026-12-31")).toEqual({ year: 2027, quarter: 1 });
    expect(firstUnsettledQuarter("2027-03-31")).toEqual({ year: 2027, quarter: 2 });
  });

  it("stays in a quarter that is only part settled", () => {
    expect(firstUnsettledQuarter("2027-02-15")).toEqual({ year: 2027, quarter: 1 });
  });
});

describe("generateQuarterLines", () => {
  const PROPERTIES: ServiceChargeProperty[] = [
    { assetId: "a", assetName: "305 EMIRATES GARDEN", costCenterId: "cc-a", areaSqft: 454, ratePerSqft: 13.9808, paidTo: "2026-12-31" },
    { assetId: "b", assetName: "607 CRECENT IMPZ", costCenterId: "cc-b", areaSqft: 496, ratePerSqft: 14.0069, paidTo: "2026-12-31" },
    { assetId: "c", assetName: "NO COST CENTRE", costCenterId: null, areaSqft: 500, ratePerSqft: 10, paidTo: null },
    { assetId: "d", assetName: "NO RATE", costCenterId: "cc-d", areaSqft: 500, ratePerSqft: 0, paidTo: null },
  ];

  it("raises a line per chargeable property", () => {
    const { lines } = generateQuarterLines(PROPERTIES, 2027, 1);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toEqual({
      costCenterId: "cc-a",
      amount: 1586.82,
      periodFrom: "2027-01-01",
      periodTill: "2027-03-31",
      remarks: "Q1 2027 service charge · 454 sqft @ 13.9808",
    });
  });

  it("says why it left a property out", () => {
    const { skipped } = generateQuarterLines(PROPERTIES, 2027, 1);
    expect(skipped).toEqual([
      { assetName: "NO COST CENTRE", reason: "no cost centre" },
      { assetName: "NO RATE", reason: "no rate on the property" },
    ]);
  });

  it("cannot charge a quarter the agent already paid", () => {
    const { lines, skipped } = generateQuarterLines(PROPERTIES, 2026, 4);
    expect(lines).toHaveLength(0);
    expect(skipped.map((s) => s.reason)).toContain("settled to 2026-12-31");
  });
});

describe("resolveServiceChargeAccounts", () => {
  const CHART = [
    { id: "exp", account_name: "SERVICE CHARGES DXB" },
    { id: "prov", account_name: "  Provision   Service  Charges   Dxb " },
    { id: "other", account_name: "DEWA" },
  ];

  it("finds both however they are spaced or cased", () => {
    expect(resolveServiceChargeAccounts(CHART)).toEqual({ expenseId: "exp", provisionId: "prov" });
  });

  it("yields null rather than a plausible wrong account", () => {
    expect(resolveServiceChargeAccounts([{ id: "x", account_name: "DEWA" }])).toEqual({
      expenseId: null,
      provisionId: null,
    });
  });
});
