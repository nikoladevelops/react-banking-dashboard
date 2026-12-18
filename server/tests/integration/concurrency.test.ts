import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { ErrorKeys } from "../../src/constants/errorKeys.js";
import { AccountStatus } from "../../src/enums/account.enum.js";
import { TransactionType } from "../../src/enums/transaction.enum.js";
import Account from "../../src/models/Account.js";
import Transaction from "../../src/models/Transaction.js";
import User from "../../src/models/User.js";
import { reconcile } from "../../src/services/ledgerService.js";
import {
  PASSWORD,
  fund,
  openAccount,
  signInAdmin,
  signUp,
  testApp,
  type Agent,
} from "../helpers/api.js";
import { useTestDatabase } from "../helpers/db.js";
import { expectMoneyInvariants } from "../helpers/invariants.js";

/**
 * Races that a real bank sees every day: double clicks, two tabs, an admin
 * acting while the customer is acting. Each scenario fires the conflicting
 * requests at the same moment, many times over, and then checks the money
 * invariants. None of these may ever produce a 5xx.
 */
useTestDatabase();
const app = testApp();

const LARGE = 15_000; // above the 10,000.00 approval threshold set for tests

function send(
  agent: Agent,
  body: { from: string; to: string; amount: number | string },
  key?: string,
) {
  const req = agent.post("/api/transactions");
  if (key) req.set("Idempotency-Key", key);
  return req.send({
    fromAccountNumber: body.from,
    toAccountNumber: body.to,
    amount: body.amount,
    title: "Race",
  });
}

function times<T>(n: number, fn: (i: number) => Promise<T>): Promise<T[]> {
  return Promise.all(Array.from({ length: n }, (_, i) => fn(i)));
}

function expectNoServerErrors(results: { status: number }[]) {
  expect(results.filter((r) => r.status >= 500)).toEqual([]);
}

async function customerWithAccount(balance = 0) {
  const customer = await signUp(app);
  const account = await openAccount(customer.agent);
  if (balance > 0) await fund(account.id, balance);
  return { ...customer, account };
}

describe("double submits (same idempotency key)", () => {
  it("send everything once even when the request races itself", async () => {
    // The balance covers exactly one transfer: the losing duplicate must get
    // the replay, not "insufficient balance" for a transfer that went through.
    const runs = await times(8, async () => {
      const alice = await customerWithAccount(100_00);
      const bob = await customerWithAccount();
      const key = randomUUID();
      const body = {
        from: alice.account.accountNumber,
        to: bob.account.accountNumber,
        amount: 100,
      };
      const results = await times(3, () => send(alice.agent, body, key));
      return { results, alice };
    });

    for (const { results } of runs) {
      expect(results.map((r) => r.status).sort()).toEqual([200, 200, 201]);
      expect(new Set(results.map((r) => r.body.data.id)).size).toBe(1);
    }
    expect(
      await Transaction.countDocuments({ type: TransactionType.TRANSFER }),
    ).toBe(8);
    await expectMoneyInvariants();
  });

  it("books a cash deposit once when the admin double clicks", async () => {
    const { agent: admin } = await signInAdmin(app);
    const { account } = await customerWithAccount();
    const key = randomUUID();
    const results = await times(4, () =>
      admin
        .post(`/api/admin/accounts/${account.id}/deposit`)
        .set("Idempotency-Key", key)
        .send({ amount: "250.00" }),
    );

    expect(results.map((r) => r.status).sort()).toEqual([200, 200, 200, 201]);
    expect(new Set(results.map((r) => r.body.data.id)).size).toBe(1);
    expect((await Account.findById(account.id).lean())?.balance).toBe(250_00);

    const different = await admin
      .post(`/api/admin/accounts/${account.id}/deposit`)
      .set("Idempotency-Key", key)
      .send({ amount: "300.00" });
    expect(different.status).toBe(422);
    expect(different.body.errorCode).toBe(
      ErrorKeys.transactions.idempotencyKeyReused,
    );
    await expectMoneyInvariants();
  });
});

describe("contention on the same accounts", () => {
  it("completes transfers flowing both ways between two accounts", async () => {
    const alice = await customerWithAccount(1_000_00);
    const bob = await customerWithAccount(1_000_00);
    const results = await times(60, (i) =>
      i % 2 === 0
        ? send(alice.agent, {
            from: alice.account.accountNumber,
            to: bob.account.accountNumber,
            amount: "3.17",
          })
        : send(bob.agent, {
            from: bob.account.accountNumber,
            to: alice.account.accountNumber,
            amount: "2.05",
          }),
    );

    expect(results.every((r) => r.status === 201)).toBe(true);
    const [a, b] = await Promise.all([
      Account.findById(alice.account.id).lean(),
      Account.findById(bob.account.id).lean(),
    ]);
    expect(a?.balance).toBe(1_000_00 - 30 * 317 + 30 * 205);
    expect(b?.balance).toBe(1_000_00 + 30 * 317 - 30 * 205);
    await expectMoneyInvariants();
  });

  it("lets forty customers pay one account at the same moment", async () => {
    const shop = await customerWithAccount();
    const payers = await times(40, () => customerWithAccount(50_00));
    const results = await Promise.all(
      payers.map((payer) =>
        send(payer.agent, {
          from: payer.account.accountNumber,
          to: shop.account.accountNumber,
          amount: "12.34",
        }),
      ),
    );

    expect(results.every((r) => r.status === 201)).toBe(true);
    expect((await Account.findById(shop.account.id).lean())?.balance).toBe(
      40 * 1234,
    );
    await expectMoneyInvariants();
  });

  it("never splits a transfer when the account is frozen mid-flight", async () => {
    const { agent: admin } = await signInAdmin(app);
    const alice = await customerWithAccount(500_00);
    const bob = await customerWithAccount();
    const [transfers] = await Promise.all([
      times(30, () =>
        send(alice.agent, {
          from: alice.account.accountNumber,
          to: bob.account.accountNumber,
          amount: 5,
        }),
      ),
      admin
        .patch(`/api/admin/accounts/${alice.account.id}/status`)
        .send({ status: AccountStatus.FROZEN })
        .expect(200),
    ]);

    expectNoServerErrors(transfers);
    for (const r of transfers.filter((t) => t.status !== 201))
      expect(r.body.errorCode).toBe(ErrorKeys.transactions.accountNotActive);
    const sent = transfers.filter((r) => r.status === 201).length;
    expect((await Account.findById(bob.account.id).lean())?.balance).toBe(
      sent * 5_00,
    );
    await expectMoneyInvariants();
  });
});

describe("closing accounts while money moves", () => {
  it("never strands money or a transfer in a closed account", async () => {
    const runs = await times(12, async (i) => {
      const owner = await customerWithAccount();
      const sender = await customerWithAccount(30_000_00);
      // Half the runs race a small (instant) transfer, half a large one that
      // waits for approval and so never touches the balance being checked.
      const amount = i % 2 === 0 ? 20 : LARGE;
      return Promise.all([
        owner.agent.delete(`/api/accounts/${owner.account.id}`),
        send(sender.agent, {
          from: sender.account.accountNumber,
          to: owner.account.accountNumber,
          amount,
        }),
      ]);
    });

    expectNoServerErrors(runs.flat());
    for (const [close, transfer] of runs) {
      // Exactly one of the two wins.
      expect([close.status === 200, transfer.status === 201]).toContain(true);
      expect(close.status === 200 && transfer.status === 201).toBe(false);
    }
    await expectMoneyInvariants();
  });

  it("keeps money that arrives while the owner closes the account", async () => {
    const { agent: admin } = await signInAdmin(app);
    const runs = await times(10, async () => {
      const owner = await customerWithAccount();
      return Promise.all([
        owner.agent.delete(`/api/accounts/${owner.account.id}`),
        admin
          .post(`/api/admin/accounts/${owner.account.id}/deposit`)
          .send({ amount: 40 }),
      ]);
    });
    expectNoServerErrors(runs.flat());
    await expectMoneyInvariants();
  });
});

describe("reviews of large transfers", () => {
  it("applies exactly one decision when admins click at the same time", async () => {
    const [{ agent: first }, { agent: second }] = await Promise.all([
      signInAdmin(app),
      signInAdmin(app),
    ]);
    const alice = await customerWithAccount(200_000_00);
    const bob = await customerWithAccount();
    const pending = await times(8, () =>
      send(alice.agent, {
        from: alice.account.accountNumber,
        to: bob.account.accountNumber,
        amount: LARGE,
      }).then((r) => r.body.data.id as string),
    );

    const decisions = await Promise.all(
      pending.map((id) =>
        Promise.all([
          first.post(`/api/admin/transactions/${id}/approve`),
          second
            .post(`/api/admin/transactions/${id}/reject`)
            .send({ reason: "Race" }),
          second.post(`/api/admin/transactions/${id}/approve`),
        ]),
      ),
    );

    expectNoServerErrors(decisions.flat());
    for (const results of decisions)
      expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    await expectMoneyInvariants();
  });
});

describe("limits that must hold under parallel requests", () => {
  it("opens no more accounts than the limit, however fast they are requested", async () => {
    const customer = await signUp(app);
    const results = await times(12, (i) =>
      customer.agent
        .post("/api/accounts")
        .send({ name: `Race ${i}`, type: "current", currency: "EUR" }),
    );

    expectNoServerErrors(results);
    expect(results.filter((r) => r.status === 201)).toHaveLength(5);
    expect(
      await Account.countDocuments({
        owner: customer.user.id,
        status: { $ne: AccountStatus.CLOSED },
      }),
    ).toBe(5);
  });

  it("never leaves an account behind for a user deleted at that moment", async () => {
    const { agent: admin } = await signInAdmin(app);
    const runs = await times(10, async () => {
      const customer = await signUp(app);
      return Promise.all([
        admin.delete(`/api/users/${customer.user.id}`),
        customer.agent
          .post("/api/accounts")
          .send({ name: "Race", type: "current", currency: "EUR" }),
      ]);
    });

    expectNoServerErrors(runs.flat());
    const owners = await Account.distinct("owner");
    expect(await User.countDocuments({ _id: { $in: owners } })).toBe(
      owners.length,
    );
  });

  it("checks at most the allowed number of passwords before locking", async () => {
    const customer = await signUp(app);
    const attempts = await times(20, () =>
      request(app)
        .post("/api/auth/login")
        .send({ username: customer.user.username, password: "Wrong!pass1" }),
    );

    expectNoServerErrors(attempts);
    // MAX_FAILED_LOGINS is 5 in tests: parallel guesses must not get more.
    expect(attempts.filter((r) => r.status === 401).length).toBeLessThanOrEqual(
      5,
    );
    const correct = await request(app)
      .post("/api/auth/login")
      .send({ username: customer.user.username, password: PASSWORD });
    expect(correct.body.errorCode).toBe(ErrorKeys.auth.accountLocked);
  });
});

describe("auditing while money moves", () => {
  it("reconciles cleanly at any moment, not only when the bank is idle", async () => {
    const customers = await times(6, () => customerWithAccount(1_000_00));
    const transfers = times(120, (i) => {
      const from = customers[i % 6]!;
      const to = customers[(i * 5 + 1) % 6]!;
      if (from === to) return Promise.resolve({ status: 201 });
      return send(from.agent, {
        from: from.account.accountNumber,
        to: to.account.accountNumber,
        amount: (i % 7) + 1,
      });
    });
    // Audit continuously for as long as the transfers are running.
    let running = true;
    const reports: Awaited<ReturnType<typeof reconcile>>[] = [];
    const auditor = (async () => {
      while (running) reports.push(await reconcile());
    })();

    const results = await transfers;
    running = false;
    await auditor;

    expectNoServerErrors(results);
    expect(reports.length).toBeGreaterThan(3);
    for (const report of reports) expect(report.mismatches).toEqual([]);
    await expectMoneyInvariants();
  });
});
