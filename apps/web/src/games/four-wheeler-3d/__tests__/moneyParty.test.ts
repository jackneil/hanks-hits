import { describe, expect, it } from "vitest";
import {
  BILL_VALUES,
  UNLIMITED_TOTAL,
  amountInWords,
  billLabel,
  jackpotBills,
  partySpeech,
} from "../components/ui/MoneyParty";
import {
  UNLIMITED_MONEY,
  UNLIMITED_REFILL_BELOW,
  defaultProgress,
  withUnlimitedMoney,
} from "../lib/store";

describe("the money party", () => {
  it("rains every single dollar: the bills add up to exactly the jackpot", () => {
    const bills = jackpotBills();
    expect(bills.reduce((a, b) => a + b, 0)).toBe(UNLIMITED_TOTAL);
    expect(UNLIMITED_TOTAL).toBe(999_999_999);
    // Every bill size Hank asked for shows up at least once.
    for (const value of BILL_VALUES) expect(bills).toContain(value);
  });

  it("labels bills short enough to read while falling", () => {
    expect(billLabel(1)).toBe("$1");
    expect(billLabel(5_000)).toBe("$5K");
    expect(billLabel(100_000_000)).toBe("$100M");
  });

  it("says the amount in words, not digit by digit", () => {
    expect(amountInWords(999_999_999)).toBe(
      "nine hundred ninety-nine million, nine hundred ninety-nine thousand, nine hundred ninety-nine dollars",
    );
    expect(partySpeech("Hank", "a lot")).toMatch(/Hank's got the money/);
  });
});

describe("unlimited money", () => {
  it("refills the wallet once it drops under the floor, only after the code", () => {
    const poor = { ...defaultProgress, money: 500 };
    expect(withUnlimitedMoney(poor).money).toBe(500);
    const rich = { ...poor, unlimitedMoney: true };
    expect(withUnlimitedMoney(rich).money).toBe(UNLIMITED_MONEY);
    const fine = { ...rich, money: UNLIMITED_REFILL_BELOW + 1 };
    expect(withUnlimitedMoney(fine).money).toBe(UNLIMITED_REFILL_BELOW + 1);
  });
});
