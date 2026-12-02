import { describe, expect, it } from "vitest";

import { accountAmountFor, accountRateFor, baseOf } from "../own-currency";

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
