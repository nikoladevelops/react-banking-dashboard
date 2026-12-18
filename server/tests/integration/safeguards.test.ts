import mongoose from "mongoose";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorKeys } from "../../src/constants/errorKeys.js";
import { AccountStatus } from "../../src/enums/account.enum.js";
import Account from "../../src/models/Account.js";
import Transaction from "../../src/models/Transaction.js";
import { runInTransaction } from "../../src/utils/db.js";
import { MAX_BALANCE_CENTS } from "../../src/utils/money.js";
import {
  PASSWORD,
  balanceOf,
  fund,
  openAccount,
  signInAdmin,
  signUp,
  testApp,
} from "../helpers/api.js";
import { useTestDatabase } from "../helpers/db.js";
import { expectMoneyInvariants } from "../helpers/invariants.js";

useTestDatabase();
const app = testApp();

afterEach(() => {
  vi.useRealTimers();
});

async function customerWithAccount(balance = 0) {
  const customer = await signUp(app);
  const account = await openAccount(customer.agent);
  if (balance > 0) await fund(account.id, balance);
  return { ...customer, account };
}

describe("the database's own guards", () => {
  it("refuses a negative or fractional balance even from code that skips every check", async () => {
    const { account } = await customerWithAccount(10_00);

    await expect(
      Account.updateOne({ _id: account.id }, { $inc: { balance: -10_01 } }),
    ).rejects.toMatchObject({ code: 121 });
    await expect(
      Account.updateOne({ _id: account.id }, { $inc: { balance: 0.5 } }),
    ).rejects.toMatchObject({ code: 121 });
    await expect(
      Transaction.collection.insertOne({
        toAccount: new mongoose.Types.ObjectId(),
        amount: 0,
        currency: "EUR",
        status: "completed",
      }),
    ).rejects.toMatchObject({ code: 121 });

    expect((await Account.findById(account.id).lean())?.balance).toBe(10_00);
  });

  it("caps what one account can hold, so balance arithmetic stays exact", async () => {
    const rich = await customerWithAccount();
    const payer = await customerWithAccount(100_00);
    await Account.updateOne(
      { _id: rich.account.id },
      { $set: { balance: MAX_BALANCE_CENTS - 1_00 } },
    );
    const { agent: admin } = await signInAdmin(app);

    const deposit = await admin
      .post(`/api/admin/accounts/${rich.account.id}/deposit`)
      .send({ amount: 2 });
    expect(deposit.status).toBe(400);
    expect(deposit.body.errorCode).toBe(ErrorKeys.accounts.balanceLimitReached);

    const transfer = await payer.agent.post("/api/transactions").send({
      fromAccountNumber: payer.account.accountNumber,
      toAccountNumber: rich.account.accountNumber,
      amount: 2,
      title: "Too much",
    });
    expect(transfer.status).toBe(400);
    expect(transfer.body.errorCode).toBe(
      ErrorKeys.accounts.balanceLimitReached,
    );
    // The debit was rolled back with the refused credit.
    expect(await balanceOf(payer.agent, payer.account.id)).toBe(100_00);
  });
});

describe("transfers waiting for approval", () => {
  async function pending() {
    const alice = await customerWithAccount(15_000_00);
    const bob = await customerWithAccount();
    const res = await alice.agent
      .post("/api/transactions")
      .send({
        fromAccountNumber: alice.account.accountNumber,
        toAccountNumber: bob.account.accountNumber,
        amount: 15_000, // everything: the sender's balance drops to zero
        title: "Car",
      })
      .expect(201);
    const { agent: admin } = await signInAdmin(app);
    return { alice, bob, admin, tx: res.body.data as { id: string } };
  }

  it("keep both accounts open until they are reviewed", async () => {
    const { alice, bob, admin, tx } = await pending();
    const [sender, recipient] = await Promise.all([
      alice.agent.get(`/api/accounts/${alice.account.id}`),
      bob.agent.get(`/api/accounts/${bob.account.id}`),
    ]);
    expect(sender.body.data).toMatchObject({ balance: 0, pendingTransfers: 1 });
    expect(recipient.body.data).toMatchObject({
      balance: 0,
      pendingTransfers: 1,
    });

    for (const [agent, id] of [
      [alice.agent, alice.account.id],
      [bob.agent, bob.account.id],
    ] as const) {
      const close = await agent.delete(`/api/accounts/${id}`);
      expect(close.status).toBe(409);
      expect(close.body.errorCode).toBe(ErrorKeys.accounts.hasPendingTransfers);
    }

    await admin.post(`/api/admin/transactions/${tx.id}/approve`).expect(200);
    expect(
      (await alice.agent.get(`/api/accounts/${alice.account.id}`)).body.data
        .pendingTransfers,
    ).toBe(0);
    await alice.agent.delete(`/api/accounts/${alice.account.id}`).expect(200);
    await expectMoneyInvariants();
  });

  it("cannot be approved by a forged request from another origin (CSRF)", async () => {
    const { admin, tx } = await pending();
    // What a hidden form on a sibling subdomain would send if the admin's
    // cookies went along (they would with SameSite=None, or from the same site).
    const forged = await admin
      .post(`/api/admin/transactions/${tx.id}/approve`)
      .set("Origin", "https://evil.example");
    expect(forged.status).toBe(403);
    expect(forged.body.errorCode).toBe(ErrorKeys.auth.untrustedOrigin);
    const nullOrigin = await admin
      .post(`/api/admin/transactions/${tx.id}/approve`)
      .set("Origin", "null");
    expect(nullOrigin.status).toBe(403);
    expect((await Transaction.findById(tx.id))?.status).toBe("pending");

    // The real frontend's own request goes through.
    await admin
      .post(`/api/admin/transactions/${tx.id}/approve`)
      .set("Origin", "http://localhost:5173")
      .expect(200);
    await expectMoneyInvariants();
  });

  it("cannot be approved into a frozen account, and refund even a frozen sender", async () => {
    const { alice, bob, admin, tx } = await pending();
    await admin
      .patch(`/api/admin/accounts/${bob.account.id}/status`)
      .send({ status: AccountStatus.FROZEN })
      .expect(200);

    const approve = await admin.post(
      `/api/admin/transactions/${tx.id}/approve`,
    );
    expect(approve.status).toBe(400);
    expect(approve.body.errorCode).toBe(
      ErrorKeys.transactions.accountNotActive,
    );
    // Nothing happened: still pending, still held, counters untouched.
    expect((await Transaction.findById(tx.id).lean())?.status).toBe("pending");
    expect(
      (await Account.findById(bob.account.id).lean())?.pendingTransfers,
    ).toBe(1);

    await admin
      .patch(`/api/admin/accounts/${alice.account.id}/status`)
      .send({ status: AccountStatus.FROZEN })
      .expect(200);
    await admin
      .post(`/api/admin/transactions/${tx.id}/reject`)
      .send({ reason: "Recipient under review" })
      .expect(200);

    const sender = await Account.findById(alice.account.id).lean();
    expect(sender).toMatchObject({
      balance: 15_000_00,
      pendingTransfers: 0,
      status: AccountStatus.FROZEN,
    });
    await expectMoneyInvariants();
  });
});

describe("sessions", () => {
  it("a password change ends other sessions at once, access tokens included", async () => {
    const { agent: phone, body } = await signUp(app);
    const laptop = request.agent(app);
    await laptop
      .post("/api/auth/login")
      .send({ username: body.username, password: PASSWORD })
      .expect(200);

    // JWT times are whole seconds: change the password a little later.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 2_000);

    await phone
      .post("/api/auth/change-password")
      .send({
        currentPassword: PASSWORD,
        newPassword: "N3w!password",
        confirmNewPassword: "N3w!password",
      })
      .expect(200);

    const stale = await laptop.get("/api/auth/me");
    expect(stale.status).toBe(401);
    expect(stale.body.errorCode).toBe(ErrorKeys.auth.tokenInvalid);
    // The device that changed it got a fresh session.
    await phone.get("/api/auth/me").expect(200);
  });
});

describe("contention budget", () => {
  it("gives up with a retryable 503 instead of hanging on endless write conflicts", async () => {
    let attempts = 0;
    const work = async () => {
      attempts += 1;
      const conflict = new mongoose.mongo.MongoServerError({
        message: "WriteConflict",
        code: 112,
      });
      conflict.addErrorLabel("TransientTransactionError");
      throw conflict;
    };

    await expect(
      runInTransaction(work, { retryBudgetMs: 100 }),
    ).rejects.toMatchObject({
      statusCode: 503,
      errorKey: ErrorKeys.server.busy,
    });
    expect(attempts).toBeGreaterThan(1);
  });
});

describe("reconciliation report", () => {
  it("shows where every cent is, per currency", async () => {
    const alice = await customerWithAccount(20_000_00);
    const bob = await customerWithAccount();
    await alice.agent
      .post("/api/transactions")
      .send({
        fromAccountNumber: alice.account.accountNumber,
        toAccountNumber: bob.account.accountNumber,
        amount: 12_000,
        title: "Held",
      })
      .expect(201);
    const { agent: admin } = await signInAdmin(app);

    const report = (await admin.get("/api/admin/reconciliation").expect(200))
      .body.data;
    expect(report).toMatchObject({
      ok: true,
      mismatches: [],
      problems: [],
      checkedAccounts: 2,
      checkedTransactions: 2,
      currencies: [
        {
          currency: "EUR",
          deposited: 20_000_00,
          inAccounts: 8_000_00,
          held: 12_000_00,
          balanced: true,
        },
      ],
    });

    // A counter that drifted (e.g. by hand in the shell) is reported.
    await Account.updateOne(
      { _id: bob.account.id },
      { $set: { pendingTransfers: 3 } },
    );
    const drifted = (await admin.get("/api/admin/reconciliation")).body.data;
    expect(drifted.ok).toBe(false);
    expect(drifted.problems).toEqual([
      {
        kind: "pendingCountMismatch",
        accountNumber: bob.account.accountNumber,
        recorded: 3,
        actual: 1,
      },
    ]);
  });
});
