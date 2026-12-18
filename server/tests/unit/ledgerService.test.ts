import { Types } from "mongoose";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/repositories/accountRepository.js", () => ({
  default: { forReconciliation: vi.fn() },
}));
vi.mock("../../src/repositories/transactionRepository.js", () => ({
  default: { ledgerByAccount: vi.fn(), totalsByCurrency: vi.fn() },
}));
vi.mock("../../src/utils/db.js", () => ({
  runInTransaction: (work: (session: object) => unknown) => work({}),
}));

const { default: accountRepository } =
  await import("../../src/repositories/accountRepository.js");
const { default: transactionRepository } =
  await import("../../src/repositories/transactionRepository.js");
const { reconcile } = await import("../../src/services/ledgerService.js");

function account(
  id: Types.ObjectId,
  fields: Partial<{
    accountNumber: string;
    balance: number;
    currency: string;
    status: string;
    pendingTransfers: number;
  }>,
) {
  return {
    _id: id,
    accountNumber: "X",
    balance: 0,
    currency: "EUR",
    status: "active",
    pendingTransfers: 0,
    ...fields,
  };
}

describe("ledgerService.reconcile", () => {
  it("flags only accounts whose balance differs from credits minus debits", async () => {
    const ok = new Types.ObjectId();
    const tampered = new Types.ObjectId();
    const untouched = new Types.ObjectId();

    vi.mocked(accountRepository.forReconciliation).mockResolvedValue([
      account(ok, { accountNumber: "A", balance: 700 }),
      account(tampered, { accountNumber: "B", balance: 999_999 }),
      account(untouched, { accountNumber: "C" }),
    ] as never);
    vi.mocked(transactionRepository.ledgerByAccount).mockResolvedValue([
      {
        account: ok,
        credits: 1000,
        debits: 300,
        pending: 0,
        currencies: ["EUR"],
      },
      {
        account: tampered,
        credits: 500,
        debits: 0,
        pending: 0,
        currencies: ["EUR"],
      },
    ]);
    vi.mocked(transactionRepository.totalsByCurrency).mockResolvedValue([
      { currency: "EUR", deposited: 1500, held: 0, transactions: 3 },
    ]);

    const report = await reconcile();

    expect(report.checkedAccounts).toBe(3);
    expect(report.checkedTransactions).toBe(3);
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
    expect(report.currencies).toEqual([
      {
        currency: "EUR",
        deposited: 1500,
        inAccounts: 700 + 999_999,
        held: 0,
        balanced: false,
      },
    ]);
    expect(report.ok).toBe(false);
  });

  it("reports every other broken invariant", async () => {
    const closed = new Types.ObjectId();
    const drifted = new Types.ObjectId();
    const mixed = new Types.ObjectId();
    const ghost = new Types.ObjectId();

    vi.mocked(accountRepository.forReconciliation).mockResolvedValue([
      account(closed, {
        accountNumber: "CLOSED",
        status: "closed",
        balance: 5,
      }),
      account(drifted, { accountNumber: "DRIFT", pendingTransfers: 2 }),
      account(mixed, { accountNumber: "MIXED", currency: "USD", balance: 10 }),
    ] as never);
    vi.mocked(transactionRepository.ledgerByAccount).mockResolvedValue([
      {
        account: closed,
        credits: 5,
        debits: 0,
        pending: 1,
        currencies: ["EUR"],
      },
      { account: drifted, credits: 0, debits: 0, pending: 1, currencies: [] },
      {
        account: mixed,
        credits: 10,
        debits: 0,
        pending: 0,
        currencies: ["USD", "EUR"],
      },
      {
        account: ghost,
        credits: 1,
        debits: 0,
        pending: 0,
        currencies: ["EUR"],
      },
    ]);
    vi.mocked(transactionRepository.totalsByCurrency).mockResolvedValue([]);

    const report = await reconcile();

    expect(report.mismatches).toEqual([]);
    expect(report.problems).toEqual([
      {
        kind: "closedAccountHoldsMoney",
        accountNumber: "CLOSED",
        currency: "EUR",
        balance: 5,
      },
      {
        kind: "closedAccountHasPendingTransfer",
        accountNumber: "CLOSED",
        pending: 1,
      },
      {
        kind: "pendingCountMismatch",
        accountNumber: "CLOSED",
        recorded: 0,
        actual: 1,
      },
      {
        kind: "pendingCountMismatch",
        accountNumber: "DRIFT",
        recorded: 2,
        actual: 1,
      },
      {
        kind: "currencyMismatch",
        accountNumber: "MIXED",
        accountCurrency: "USD",
        transactionCurrencies: ["EUR"],
      },
      { kind: "unknownAccount", accountId: ghost.toString() },
    ]);
    expect(report.ok).toBe(false);
  });

  it("is ok when everything adds up", async () => {
    const a = new Types.ObjectId();
    vi.mocked(accountRepository.forReconciliation).mockResolvedValue([
      account(a, { balance: 400, pendingTransfers: 1 }),
    ] as never);
    vi.mocked(transactionRepository.ledgerByAccount).mockResolvedValue([
      {
        account: a,
        credits: 1000,
        debits: 600,
        pending: 1,
        currencies: ["EUR"],
      },
    ]);
    vi.mocked(transactionRepository.totalsByCurrency).mockResolvedValue([
      { currency: "EUR", deposited: 1000, held: 600, transactions: 2 },
    ]);

    const report = await reconcile();
    expect(report).toMatchObject({ ok: true, mismatches: [], problems: [] });
    expect(report.currencies[0]).toMatchObject({ balanced: true });
  });
});
