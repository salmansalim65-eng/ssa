import { describe, expect, it } from "vitest";

import { addToMonth, monthAmounts, ownCurrencyNet, yearAmounts, type CurrencyMonths } from "@/lib/reports/currency-totals";

const line = (o: object) => ({
  debit_amount: 0,
  credit_amount: 0,
  doc_debit_amount: 0,
  doc_credit_amount: 0,
  currency_code: "PKR",
  ...o,
});

describe("expense figures in their own currency", () => {
  it("reads the voucher's amount, not the base one", () => {
    expect(ownCurrencyNet(line({ debit_amount: 1067, doc_debit_amount: 80000 }), "SAR")).toEqual({ code: "PKR", value: 80000 });
    expect(ownCurrencyNet(line({ credit_amount: "10", doc_credit_amount: "750" }), "SAR")).toEqual({ code: "PKR", value: -750 });
  });

  it("keeps a line that has only a base figure, in base", () => {
    expect(ownCurrencyNet(line({ debit_amount: 5 }), "SAR")).toEqual({ code: "SAR", value: 5 });
    expect(ownCurrencyNet(line({ debit_amount: 5, currency_code: null }), "SAR")).toEqual({ code: "SAR", value: 5 });
  });

  it("never adds two currencies together", () => {
    const m: CurrencyMonths = new Map();
    addToMonth(m, "PKR", 9, 80000);
    addToMonth(m, "AED", 9, 3272);
    addToMonth(m, "PKR", 10, 20000);
    const codes = ["PKR", "AED", "SAR"];
    expect(monthAmounts(m, 9, codes)).toEqual([{ code: "PKR", value: 80000 }, { code: "AED", value: 3272 }]);
    expect(monthAmounts(m, 0, codes)).toEqual([]);
    expect(yearAmounts(m, codes)).toEqual([{ code: "PKR", value: 100000 }, { code: "AED", value: 3272 }]);
  });
});
