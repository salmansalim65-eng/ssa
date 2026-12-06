import { describe, expect, it } from "vitest";

import { accountAmountAgrees, accountAmountFor, accountRateFor, baseOf } from "../own-currency";

describe("a line in its account's own currency", () => {
  // SAR is base. A voucher written in rupees at 0.0135 SAR per rupee, on an
  // account kept in AED at 1.02 SAR per AED.
  const base = baseOf(100_000, 0.0135);

  it("settles the base from the voucher alone", () => {
    expect(base).toBe(1350);
  });

  it("works the account's amount out from the rate", () => {
    expect(accountAmountFor(base, 1.02)).toBe(1323.53);
  });

  it("works the rate out from an amount somebody insists on", () => {
    // "They will accept 1,300 AED for it" — so the rate was 1.038461.
    expect(accountRateFor(base, 1300)).toBe(1.038462);
  });

  it("comes back to the same base either way", () => {
    const amount = accountAmountFor(base, 1.02);
    expect(Math.abs(amount * accountRateFor(base, amount) - base)).toBeLessThan(0.01);
  });

  it("answers nothing rather than a wrong number", () => {
    expect(accountAmountFor(base, 0)).toBe(0);
    expect(accountAmountFor(0, 1.02)).toBe(0);
    expect(accountRateFor(base, 0)).toBe(0);
    expect(accountRateFor(0, 1300)).toBe(0);
  });
});

describe("an amount somebody typed", () => {
  // The real voucher: AED 1,100,000 left FAB, SAR 1,116,744 reached Riyad Bank.
  const base = 1_116_744;
  const typed = 1_100_000;
  const rate = accountRateFor(base, typed);

  it("implies a rate the ledger stores to six places", () => {
    expect(rate).toBe(1.015222);
  });

  it("stands, rather than being replaced by the rounding artefact", () => {
    // Working the amount back out of the rounded rate loses twenty fils.
    expect(accountAmountFor(base, rate)).toBe(1_099_999.8);
    expect(accountAmountAgrees(base, rate, typed)).toBe(true);
  });

  it("is worked out again once it truly disagrees", () => {
    expect(accountAmountAgrees(base, rate, 1_094_847.06)).toBe(false);
    expect(accountAmountAgrees(base, 1.02, typed)).toBe(false);
  });

  it("holds for small amounts, where the tolerance is a fils", () => {
    const smallRate = accountRateFor(1020, 1000);
    expect(accountAmountAgrees(1020, smallRate, 1000)).toBe(true);
    expect(accountAmountAgrees(1020, smallRate, 999)).toBe(false);
  });

  it("is false for anything missing, so the amount gets worked out", () => {
    expect(accountAmountAgrees(0, rate, typed)).toBe(false);
    expect(accountAmountAgrees(base, 0, typed)).toBe(false);
    expect(accountAmountAgrees(base, rate, 0)).toBe(false);
  });
});
