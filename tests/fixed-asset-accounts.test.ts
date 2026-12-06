import { describe, expect, it } from "vitest";

import { fixedAssetAccounts, type FixedAssetChartRow } from "@/lib/accounts/fixed-asset-accounts";

function row(
  id: string,
  account_name: string,
  parent_id: string | null,
  is_group = false,
  extra: Partial<FixedAssetChartRow> = {},
): FixedAssetChartRow {
  return { id, account_name, parent_id, is_group, ...extra };
}

/** The shape SSA's own chart has: FIXED ASSETS over properties and vehicles. */
const CHART: FixedAssetChartRow[] = [
  row("assets", "ASSETS", null, true),
  row("fa", "FIXED ASSETS", "assets", true),
  row("props", "PROPERTIES", "fa", true),
  row("dxb", "DUBAI PROPERTIES", "props", true),
  row("p1", "213 SHAMAL", "dxb"),
  row("p2", "607 CRECENT IMPZ", "dxb"),
  row("veh", "VEHICLES", "fa", true),
  row("v1", "GMC 2025", "veh"),
  row("v2", "OSHAN X7 BK-5897", "veh"),
  row("inv", "INVESTMENTS", "fa", true),
  row("i1", "MBL INVESTMENT", "inv"),
  row("bank", "CURRENT ASSETS", "assets", true),
  row("b1", "FAB BANK", "bank", false, { is_bank: true }),
];

describe("fixedAssetAccounts", () => {
  it("offers vehicles alongside properties", () => {
    const names = fixedAssetAccounts(CHART).map((a) => a.account_name);
    expect(names).toContain("GMC 2025");
    expect(names).toContain("OSHAN X7 BK-5897");
    expect(names).toContain("213 SHAMAL");
    expect(names).toContain("MBL INVESTMENT");
  });

  it("leaves out the groups themselves and anything outside FIXED ASSETS", () => {
    const names = fixedAssetAccounts(CHART).map((a) => a.account_name);
    expect(names).not.toContain("VEHICLES");
    expect(names).not.toContain("DUBAI PROPERTIES");
    expect(names).not.toContain("FAB BANK");
  });

  it("sorts by name so the picker reads the same every time", () => {
    const names = fixedAssetAccounts(CHART).map((a) => a.account_name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });

  it("finds the group however it is spelled", () => {
    const spelled = CHART.map((r) => (r.id === "fa" ? { ...r, account_name: "Fixed  Assets" } : r));
    expect(fixedAssetAccounts(spelled).map((a) => a.account_name)).toContain("GMC 2025");
  });

  it("falls back to every non-bank asset when no FIXED ASSETS group exists", () => {
    const flat: FixedAssetChartRow[] = [
      row("a", "GMC 2025", null),
      row("b", "FAB BANK", null, false, { is_bank: true }),
      row("c", "PETTY CASH", null, false, { is_cash: true }),
      row("g", "SOME GROUP", null, true),
    ];
    expect(fixedAssetAccounts(flat).map((a) => a.account_name)).toEqual(["GMC 2025"]);
  });

  it("does not hang on a parent_id cycle", () => {
    const looped: FixedAssetChartRow[] = [
      row("fa", "FIXED ASSETS", "veh", true),
      row("veh", "VEHICLES", "fa", true),
      row("v1", "GMC 2025", "veh"),
    ];
    expect(fixedAssetAccounts(looped).map((a) => a.account_name)).toEqual(["GMC 2025"]);
  });
});
