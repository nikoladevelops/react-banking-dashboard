import { Types } from "mongoose";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/repositories/accountRepository.js", () => ({
  default: { allBalances: vi.fn() },
}));
vi.mock("../../src/repositories/transactionRepository.js", () => ({
  default: { ledgerTotals: vi.fn() },
}));

const { default: accountRepository } =
  await import("../../src/repositories/accountRepository.js");
const { default: transactionRepository } =
  await import("../../src/repositories/transactionRepository.js");
const { reconcile } = await import("../../src/services/ledgerService.js");

describe("ledgerService.reconcile", () => {
  it("flags only accounts whose balance differs from credits minus debits", async () => {
    const ok = new Types.ObjectId();
    const tampered = new Types.ObjectId();
    const untouched = new Types.ObjectId();

    vi.mocked(accountRepository.allBalances).mockResolvedValue([
      { _id: ok, accountNumber: "A", balance: 700, currency: "EUR" },
      { _id: tampered, accountNumber: "B", balance: 999_999, currency: "EUR" },
      { _id: untouched, accountNumber: "C", balance: 0, currency: "EUR" },
    ] as never);
    vi.mocked(transactionRepository.ledgerTotals).mockResolvedValue([
      { account: ok, credits: 1000, debits: 300 },
      { account: tampered, credits: 500, debits: 0 },
    ]);

    const report = await reconcile();

    expect(report.checkedAccounts).toBe(3);
    expect(report.mismatches).toEqual([
      {
        accountId: tampered.toString(),
        accountNumber: "B",
        currency: "EUR",
        balance: 999_999,
        expected: 500,
        difference: 999_499,
      },
    ]);
  });
});
