import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ErrorKeys } from "../../src/constants/errorKeys.js";
import Account from "../../src/models/Account.js";
import Transaction from "../../src/models/Transaction.js";
import { TransactionType } from "../../src/enums/transaction.enum.js";
import { reconcile } from "../../src/services/ledgerService.js";
import {
  balanceOf,
  fund,
  openAccount,
  signInAdmin,
  signUp,
  testApp,
  type Agent,
} from "../helpers/api.js";
import { useTestDatabase } from "../helpers/db.js";

useTestDatabase();
const app = testApp();

async function twoCustomers(startingBalance = 100_00) {
  const alice = await signUp(app);
  const bob = await signUp(app);
  const from = await openAccount(alice.agent, { name: "Alice main" });
  const to = await openAccount(bob.agent, { name: "Bob main" });
  if (startingBalance > 0) await fund(from.id, startingBalance);
  return { alice, bob, from, to };
}

function send(agent: Agent, body: Record<string, unknown>, key?: string) {
  const req = agent.post("/api/transactions");
  if (key) req.set("Idempotency-Key", key);
  return req.send({ title: "Test transfer", ...body });
}

describe("transfers", () => {
  it("moves money and records it for both parties", async () => {
    const { alice, bob, from, to } = await twoCustomers();
    const res = await send(alice.agent, {
      fromAccountNumber: from.accountNumber,
      toAccountNumber: to.accountNumber,
      amount: 25.5,
      description: "Lunch",
    });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      amount: 2550,
      currency: "EUR",
      status: "completed",
      direction: "outgoing",
      description: "Lunch",
    });

    expect(await balanceOf(alice.agent, from.id)).toBe(100_00 - 2550);
    expect(await balanceOf(bob.agent, to.id)).toBe(2550);

    const bobHistory = await bob.agent.get("/api/transactions").expect(200);
    expect(bobHistory.body.data[0]).toMatchObject({
      amount: 2550,
      direction: "incoming",
    });
    expect(bobHistory.body.meta.total).toBe(1);
  });

  it("accepts IBANs typed with spaces and lower case", async () => {
    const { alice, from, to } = await twoCustomers();
    const spaced = to.accountNumber.toLowerCase().replace(/(.{4})/g, "$1 ");
    await send(alice.agent, {
      fromAccountNumber: from.accountNumber,
      toAccountNumber: spaced,
      amount: 1,
    }).expect(201);
  });

  it.each([
    [{ amount: 1000 }, 400, ErrorKeys.transactions.insufficientBalance],
    [{ amount: 0 }, 400, ErrorKeys.transactions.amountInvalid],
    [{ amount: 1.001 }, 400, ErrorKeys.transactions.amountInvalid],
    [{ amount: "ten" }, 400, ErrorKeys.transactions.amountInvalid],
    [
      { toAccountNumber: "BG00INVALID" },
      400,
      ErrorKeys.transactions.invalidIban,
    ],
    [
      { currency: "USD" },
      400,
      ErrorKeys.transactions.currencyConversionImpossible,
    ],
  ])("rejects %j", async (override, status, key) => {
    const { alice, from, to } = await twoCustomers();
    const res = await send(alice.agent, {
      fromAccountNumber: from.accountNumber,
      toAccountNumber: to.accountNumber,
      amount: 10,
      ...override,
    });
    expect(res.status).toBe(status);
    expect(res.body.errorCode).toBe(key);
    expect(await balanceOf(alice.agent, from.id)).toBe(100_00);
  });

  it("refuses to send from someone else's account", async () => {
    const { bob, from, to } = await twoCustomers();
    const res = await send(bob.agent, {
      fromAccountNumber: from.accountNumber,
      toAccountNumber: to.accountNumber,
      amount: 10,
    });
    expect(res.status).toBe(403);
    expect(res.body.errorCode).toBe(ErrorKeys.transactions.forbidden);
  });

  it("refuses frozen accounts and different currencies", async () => {
    const { alice, from, to } = await twoCustomers();
    const usd = await openAccount(alice.agent, { currency: "USD" });
    const toUsd = await send(alice.agent, {
      fromAccountNumber: from.accountNumber,
      toAccountNumber: usd.accountNumber,
      amount: 1,
    });
    expect(toUsd.body.errorCode).toBe(
      ErrorKeys.transactions.currencyConversionImpossible,
    );

    await Account.updateOne({ _id: to.id }, { status: "frozen" });
    const toFrozen = await send(alice.agent, {
      fromAccountNumber: from.accountNumber,
      toAccountNumber: to.accountNumber,
      amount: 1,
    });
    expect(toFrozen.body.errorCode).toBe(
      ErrorKeys.transactions.accountNotActive,
    );
  });

  it("never overdraws, even under 30 concurrent transfers", async () => {
    // 100.00 in the account, 30 parallel transfers of 10.00: exactly 10 may succeed.
    const { alice, from, to } = await twoCustomers(100_00);
    const results = await Promise.all(
      Array.from({ length: 30 }, () =>
        send(alice.agent, {
          fromAccountNumber: from.accountNumber,
          toAccountNumber: to.accountNumber,
          amount: 10,
        }),
      ),
    );

    const succeeded = results.filter((r) => r.status === 201).length;
    const refused = results.filter(
      (r) => r.body.errorCode === ErrorKeys.transactions.insufficientBalance,
    );
    expect(succeeded).toBe(10);
    expect(refused).toHaveLength(20);
    expect(await balanceOf(alice.agent, from.id)).toBe(0);
    expect(
      await Transaction.countDocuments({ type: TransactionType.TRANSFER }),
    ).toBe(10);
    expect((await reconcile()).mismatches).toEqual([]);
  });
});

describe("idempotency", () => {
  it("replays a retried request instead of sending twice", async () => {
    const { alice, from, to } = await twoCustomers();
    const key = randomUUID();
    const body = {
      fromAccountNumber: from.accountNumber,
      toAccountNumber: to.accountNumber,
      amount: 10,
    };

    const first = await send(alice.agent, body, key).expect(201);
    const retry = await send(alice.agent, body, key).expect(200);

    expect(retry.headers["idempotent-replayed"]).toBe("true");
    expect(retry.body.data.id).toBe(first.body.data.id);
    expect(await balanceOf(alice.agent, from.id)).toBe(90_00);
  });

  it("creates a single transfer when the same request races itself", async () => {
    const { alice, from, to } = await twoCustomers();
    const key = randomUUID();
    const body = {
      fromAccountNumber: from.accountNumber,
      toAccountNumber: to.accountNumber,
      amount: 10,
    };

    const results = await Promise.all(
      Array.from({ length: 5 }, () => send(alice.agent, body, key)),
    );
    expect(results.every((r) => r.status === 201 || r.status === 200)).toBe(
      true,
    );
    expect(new Set(results.map((r) => r.body.data.id)).size).toBe(1);
    expect(await balanceOf(alice.agent, from.id)).toBe(90_00);
  });

  it("refuses a key reused for a different transfer, and malformed keys", async () => {
    const { alice, from, to } = await twoCustomers();
    const key = randomUUID();
    const body = {
      fromAccountNumber: from.accountNumber,
      toAccountNumber: to.accountNumber,
    };
    await send(alice.agent, { ...body, amount: 10 }, key).expect(201);

    const changed = await send(alice.agent, { ...body, amount: 20 }, key);
    expect(changed.status).toBe(422);
    expect(changed.body.errorCode).toBe(
      ErrorKeys.transactions.idempotencyKeyReused,
    );

    const malformed = await send(
      alice.agent,
      { ...body, amount: 1 },
      "no spaces allowed",
    );
    expect(malformed.body.errorCode).toBe(
      ErrorKeys.transactions.idempotencyKeyInvalid,
    );
  });
});

describe("reading transactions", () => {
  it("shows a transaction to both parties and to nobody else", async () => {
    const { alice, bob, from, to } = await twoCustomers();
    const stranger = await signUp(app);
    const tx = (
      await send(alice.agent, {
        fromAccountNumber: from.accountNumber,
        toAccountNumber: to.accountNumber,
        amount: 5,
      })
    ).body.data;

    await alice.agent.get(`/api/transactions/${tx.id}`).expect(200);
    await bob.agent.get(`/api/transactions/${tx.id}`).expect(200);
    const res = await stranger.agent.get(`/api/transactions/${tx.id}`);
    expect(res.status).toBe(404);
  });

  it("filters by account and keeps history after the account is closed", async () => {
    const { alice, from, to } = await twoCustomers();
    const second = await openAccount(alice.agent, { name: "Second" });
    await send(alice.agent, {
      fromAccountNumber: from.accountNumber,
      toAccountNumber: to.accountNumber,
      amount: 1,
    });
    await send(alice.agent, {
      fromAccountNumber: from.accountNumber,
      toAccountNumber: second.accountNumber,
      amount: 2,
    });

    const onlySecond = await alice.agent
      .get(`/api/transactions?accountId=${second.id}`)
      .expect(200);
    expect(onlySecond.body.data).toHaveLength(1);
    expect(onlySecond.body.data[0].direction).toBe("internal");

    // Move the money back out and close the second account: the transfer stays visible.
    await send(alice.agent, {
      fromAccountNumber: second.accountNumber,
      toAccountNumber: from.accountNumber,
      amount: 2,
    });
    await alice.agent.delete(`/api/accounts/${second.id}`).expect(200);
    const history = await alice.agent.get("/api/transactions").expect(200);
    expect(history.body.meta.total).toBe(4); // 3 transfers + the deposit that funded the account
  });

  it("refuses to filter by someone else's account", async () => {
    const { bob, from } = await twoCustomers();
    const res = await bob.agent.get(`/api/transactions?accountId=${from.id}`);
    expect(res.status).toBe(404);
  });
});

describe("large transfers need approval (four-eyes)", () => {
  async function pendingTransfer() {
    const parties = await twoCustomers(20_000_00);
    const res = await send(parties.alice.agent, {
      fromAccountNumber: parties.from.accountNumber,
      toAccountNumber: parties.to.accountNumber,
      amount: 15_000,
    }).expect(201);
    return { ...parties, tx: res.body.data };
  }

  it("holds the money: debited from the sender, not yet credited", async () => {
    const { alice, bob, from, to, tx } = await pendingTransfer();
    expect(tx.status).toBe("pending");
    expect(await balanceOf(alice.agent, from.id)).toBe(5_000_00);
    expect(await balanceOf(bob.agent, to.id)).toBe(0);
    expect((await reconcile()).mismatches).toEqual([]);
  });

  it("credits the recipient when an admin approves", async () => {
    const { bob, to, tx } = await pendingTransfer();
    const { agent: admin } = await signInAdmin(app);

    const queue = await admin
      .get("/api/admin/transactions/pending")
      .expect(200);
    expect(queue.body.data.map((t: { id: string }) => t.id)).toEqual([tx.id]);

    const approved = await admin
      .post(`/api/admin/transactions/${tx.id}/approve`)
      .expect(200);
    expect(approved.body.data.status).toBe("completed");
    expect(await balanceOf(bob.agent, to.id)).toBe(15_000_00);

    const twice = await admin.post(`/api/admin/transactions/${tx.id}/approve`);
    expect(twice.body.errorCode).toBe(ErrorKeys.transactions.notPending);
    expect(await balanceOf(bob.agent, to.id)).toBe(15_000_00);
  });

  it("refunds the sender when an admin rejects", async () => {
    const { alice, from, tx } = await pendingTransfer();
    const { agent: admin } = await signInAdmin(app);

    const rejected = await admin
      .post(`/api/admin/transactions/${tx.id}/reject`)
      .send({ reason: "Suspicious recipient" })
      .expect(200);
    expect(rejected.body.data).toMatchObject({
      status: "rejected",
      rejectionReason: "Suspicious recipient",
    });
    expect(await balanceOf(alice.agent, from.id)).toBe(20_000_00);
    expect((await reconcile()).mismatches).toEqual([]);
  });

  it("lets only one of two simultaneous reviews win", async () => {
    const { tx } = await pendingTransfer();
    const { agent: admin } = await signInAdmin(app);
    const [approve, reject] = await Promise.all([
      admin.post(`/api/admin/transactions/${tx.id}/approve`),
      admin
        .post(`/api/admin/transactions/${tx.id}/reject`)
        .send({ reason: "Too late" }),
    ]);
    expect([approve.status, reject.status].sort()).toEqual([200, 400]);
    expect((await reconcile()).mismatches).toEqual([]);
  });

  it("does not let an admin approve their own transfer", async () => {
    const { agent: admin } = await signInAdmin(app);
    const own = await openAccount(admin);
    const other = await signUp(app);
    const dest = await openAccount(other.agent);
    await fund(own.id, 20_000_00);
    const tx = (
      await send(admin, {
        fromAccountNumber: own.accountNumber,
        toAccountNumber: dest.accountNumber,
        amount: 12_000,
      })
    ).body.data;

    const res = await admin.post(`/api/admin/transactions/${tx.id}/approve`);
    expect(res.status).toBe(403);
    expect(res.body.errorCode).toBe(ErrorKeys.transactions.cannotReviewOwn);
  });

  it("does not let an admin review a transfer into their own account", async () => {
    const { agent: admin } = await signInAdmin(app);
    const own = await openAccount(admin);
    const customer = await signUp(app);
    const from = await openAccount(customer.agent);
    await fund(from.id, 20_000_00);
    const tx = (
      await send(customer.agent, {
        fromAccountNumber: from.accountNumber,
        toAccountNumber: own.accountNumber,
        amount: 12_000,
      })
    ).body.data;

    for (const res of [
      await admin.post(`/api/admin/transactions/${tx.id}/approve`),
      await admin
        .post(`/api/admin/transactions/${tx.id}/reject`)
        .send({ reason: "Mine" }),
    ]) {
      expect(res.status).toBe(403);
      expect(res.body.errorCode).toBe(ErrorKeys.transactions.cannotReviewOwn);
    }
    // Another admin can.
    const { agent: colleague } = await signInAdmin(app);
    await colleague
      .post(`/api/admin/transactions/${tx.id}/approve`)
      .expect(200);
  });

  it("blocks closing an account with a transfer in flight", async () => {
    const { bob, to } = await pendingTransfer();
    const res = await bob.agent.delete(`/api/accounts/${to.id}`);
    expect(res.status).toBe(409);
    expect(res.body.errorCode).toBe(ErrorKeys.accounts.hasPendingTransfers);
  });
});
