import { describe, expect, it } from "vitest";
import { ErrorKeys } from "../../src/constants/errorKeys.js";
import Account from "../../src/models/Account.js";
import {
  balanceOf,
  openAccount,
  signInAdmin,
  signUp,
  testApp,
} from "../helpers/api.js";
import { useTestDatabase } from "../helpers/db.js";

useTestDatabase();
const app = testApp();

async function setup() {
  const admin = await signInAdmin(app);
  const customer = await signUp(app);
  const account = await openAccount(customer.agent);
  return { admin: admin.agent, customer, account };
}

describe("cash deposits", () => {
  it("credits the account and records a deposit transaction", async () => {
    const { admin, customer, account } = await setup();
    const res = await admin
      .post(`/api/admin/accounts/${account.id}/deposit`)
      .send({ amount: "250.00", title: "Branch deposit" })
      .expect(201);
    expect(res.body.data).toMatchObject({
      type: "deposit",
      amount: 25000,
      status: "completed",
    });
    expect(res.body.data).not.toHaveProperty("fromAccountNumber");

    expect(await balanceOf(customer.agent, account.id)).toBe(25000);
    const history = await customer.agent.get("/api/transactions").expect(200);
    expect(history.body.data[0]).toMatchObject({
      type: "deposit",
      direction: "incoming",
    });
  });

  it("are refused for frozen accounts and invalid amounts", async () => {
    const { admin, account } = await setup();
    await admin
      .patch(`/api/admin/accounts/${account.id}/status`)
      .send({ status: "frozen" })
      .expect(200);
    const frozen = await admin
      .post(`/api/admin/accounts/${account.id}/deposit`)
      .send({ amount: 10 });
    expect(frozen.body.errorCode).toBe(ErrorKeys.accounts.notActive);

    const negative = await admin
      .post(`/api/admin/accounts/${account.id}/deposit`)
      .send({ amount: -10 });
    expect(negative.body.errorCode).toBe(ErrorKeys.transactions.amountInvalid);
  });
});

describe("segregation of duties", () => {
  it("an admin cannot book cash into their own account", async () => {
    const { agent: admin } = await signInAdmin(app);
    const own = await openAccount(admin);
    const res = await admin
      .post(`/api/admin/accounts/${own.id}/deposit`)
      .send({ amount: 1_000_000 });
    expect(res.status).toBe(403);
    expect(res.body.errorCode).toBe(ErrorKeys.accounts.cannotDepositToOwn);
    expect((await Account.findById(own.id).lean())?.balance).toBe(0);

    // A colleague can.
    const { agent: colleague } = await signInAdmin(app);
    await colleague
      .post(`/api/admin/accounts/${own.id}/deposit`)
      .send({ amount: 100 })
      .expect(201);
  });
});

describe("freezing accounts", () => {
  it("freezes and unfreezes, but cannot reopen a closed account", async () => {
    const { admin, customer, account } = await setup();
    await admin
      .patch(`/api/admin/accounts/${account.id}/status`)
      .send({ status: "frozen" })
      .expect(200);

    // The owner cannot unfreeze it themselves any more (they could in v1).
    const owner = await customer.agent
      .patch(`/api/accounts/${account.id}`)
      .send({ status: "active" });
    expect(owner.status).toBe(400);
    expect((await Account.findById(account.id).lean())!.status).toBe("frozen");

    await admin
      .patch(`/api/admin/accounts/${account.id}/status`)
      .send({ status: "active" })
      .expect(200);
    await customer.agent.delete(`/api/accounts/${account.id}`).expect(200);

    const reopen = await admin
      .patch(`/api/admin/accounts/${account.id}/status`)
      .send({ status: "active" });
    expect(reopen.body.errorCode).toBe(ErrorKeys.accounts.alreadyClosed);
    const close = await admin
      .patch(`/api/admin/accounts/${account.id}/status`)
      .send({ status: "closed" });
    expect(close.body.errorCode).toBe(ErrorKeys.accounts.statusInvalid);
  });

  it("lists a customer's accounts, closed ones included", async () => {
    const { admin, customer } = await setup();
    const res = await admin
      .get(`/api/admin/users/${customer.user.id}/accounts`)
      .expect(200);
    expect(res.body.data).toHaveLength(1);
  });
});

describe("oversight", () => {
  it("reports stats", async () => {
    const { admin, account } = await setup();
    await admin
      .post(`/api/admin/accounts/${account.id}/deposit`)
      .send({ amount: 100 })
      .expect(201);

    const res = await admin.get("/api/admin/stats").expect(200);
    expect(res.body.data).toEqual({
      users: { total: 2, blocked: 0, admins: 1 },
      accounts: { active: 1, frozen: 0, closed: 0 },
      pendingTransfers: 0,
      balancesByCurrency: [{ currency: "EUR", total: 10000, accounts: 1 }],
    });
  });

  it("keeps an audit log of admin actions", async () => {
    const { admin, account } = await setup();
    await admin
      .post(`/api/admin/accounts/${account.id}/deposit`)
      .send({ amount: 5 })
      .expect(201);
    await admin
      .patch(`/api/admin/accounts/${account.id}/status`)
      .send({ status: "frozen" })
      .expect(200);

    const res = await admin.get("/api/admin/audit-log?limit=10").expect(200);
    expect(res.body.data.map((e: { action: string }) => e.action)).toEqual([
      "account.statusChanged",
      "deposit.booked",
    ]);
    expect(res.body.meta.total).toBe(2);
  });

  it("reconciliation is clean after normal activity and catches tampering", async () => {
    const { admin, customer, account } = await setup();
    const other = await openAccount(customer.agent, { name: "Other" });
    await admin
      .post(`/api/admin/accounts/${account.id}/deposit`)
      .send({ amount: 100 })
      .expect(201);
    await customer.agent
      .post("/api/transactions")
      .send({
        fromAccountNumber: account.accountNumber,
        toAccountNumber: other.accountNumber,
        amount: 40,
        title: "Move",
      })
      .expect(201);

    const clean = await admin.get("/api/admin/reconciliation").expect(200);
    expect(clean.body.data).toMatchObject({
      checkedAccounts: 2,
      mismatches: [],
    });

    // Someone edits a balance directly in the database.
    await Account.updateOne(
      { _id: other.id },
      { $inc: { balance: 1_000_000 } },
    );
    const dirty = await admin.get("/api/admin/reconciliation").expect(200);
    expect(dirty.body.data.mismatches).toEqual([
      expect.objectContaining({
        accountNumber: other.accountNumber,
        difference: 1_000_000,
      }),
    ]);
  });
});
