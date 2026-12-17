import { describe, expect, it } from "vitest";
import { ErrorKeys } from "../../src/constants/errorKeys.js";
import Account from "../../src/models/Account.js";
import { isValidIban } from "../../src/utils/iban.js";
import {
  balanceOf,
  fund,
  openAccount,
  signUp,
  testApp,
} from "../helpers/api.js";
import { useTestDatabase } from "../helpers/db.js";

useTestDatabase();
const app = testApp();

describe("opening accounts", () => {
  it("opens an empty EUR account with a valid IBAN", async () => {
    const { agent, user } = await signUp(app);
    const account = await openAccount(agent, {
      name: "Everyday",
      currency: "EUR",
    });
    expect(isValidIban(account.accountNumber)).toBe(true);
    expect(account).toMatchObject({
      balance: 0,
      status: "active",
      currency: "EUR",
      owner: user.id,
    });
  });

  it("cannot create money: an initial deposit is rejected", async () => {
    const { agent } = await signUp(app);
    const res = await agent
      .post("/api/accounts")
      .send({
        name: "Free money",
        type: "savings",
        currency: "EUR",
        initialDeposit: 1_000_000,
      });
    expect(res.status).toBe(400);
    expect(res.body.errorCode).toBe(ErrorKeys.validation.unknownField);
    expect(await Account.countDocuments()).toBe(0);
  });

  it("no longer opens accounts in BGN (replaced by the euro in 2026)", async () => {
    const { agent } = await signUp(app);
    const res = await agent
      .post("/api/accounts")
      .send({ name: "a", type: "savings", currency: "BGN" });
    expect(res.body.errorCode).toBe(ErrorKeys.accounts.currencyInvalid);
  });

  it("limits the number of open accounts", async () => {
    const { agent } = await signUp(app);
    for (let i = 0; i < 5; i++) await openAccount(agent);
    const res = await agent
      .post("/api/accounts")
      .send({ name: "6th", type: "savings", currency: "EUR" });
    expect(res.status).toBe(409);
    expect(res.body.errorCode).toBe(ErrorKeys.accounts.limitReached);
  });
});

describe("updating accounts", () => {
  it("lets the owner rename an account", async () => {
    const { agent } = await signUp(app);
    const account = await openAccount(agent);
    const res = await agent
      .patch(`/api/accounts/${account.id}`)
      .send({ name: "Holidays" })
      .expect(200);
    expect(res.body.data.name).toBe("Holidays");
  });

  it.each([
    ["balance", 99_999_999],
    ["owner", "000000000000000000000000"],
    ["status", "active"],
    ["accountNumber", "BG80BNBG96611020345678"],
  ])(
    "rejects mass assignment of %s and changes nothing",
    async (field, value) => {
      const { agent } = await signUp(app);
      const account = await openAccount(agent);
      const res = await agent
        .patch(`/api/accounts/${account.id}`)
        .send({ name: "x", [field]: value });
      expect(res.status).toBe(400);
      expect(res.body.errorCode).toBe(ErrorKeys.validation.unknownField);

      const stored = await Account.findById(account.id).lean();
      expect(stored).toMatchObject({
        balance: 0,
        name: "Main",
        status: "active",
      });
    },
  );
});

describe("reading accounts", () => {
  it("paginates with a total", async () => {
    const { agent } = await signUp(app);
    for (let i = 0; i < 3; i++) await openAccount(agent, { name: `A${i}` });

    const res = await agent.get("/api/accounts?limit=2&offset=0").expect(200);
    expect(res.body.data.map((a: { name: string }) => a.name)).toEqual([
      "A0",
      "A1",
    ]);
    expect(res.body.meta).toEqual({ limit: 2, offset: 0, total: 3 });
  });

  it("uses defaults without query parameters (NaN was passed to the database before)", async () => {
    const { agent } = await signUp(app);
    await openAccount(agent);
    const res = await agent.get("/api/accounts").expect(200);
    expect(res.body.meta).toEqual({ limit: 20, offset: 0, total: 1 });
  });

  it("rejects nonsense pagination", async () => {
    const { agent } = await signUp(app);
    const res = await agent.get("/api/accounts?limit=abc");
    expect(res.status).toBe(400);
    expect(res.body.errorCode).toBe(ErrorKeys.validation.invalidPagination);
  });

  it("hides other people's accounts behind a 404 (not 403), so ids cannot be probed", async () => {
    const { agent: alice } = await signUp(app);
    const { agent: bob } = await signUp(app);
    const account = await openAccount(alice);

    for (const res of [
      await bob.get(`/api/accounts/${account.id}`),
      await bob.patch(`/api/accounts/${account.id}`).send({ name: "mine now" }),
      await bob.delete(`/api/accounts/${account.id}`),
    ]) {
      expect(res.status).toBe(404);
      expect(res.body.errorCode).toBe(ErrorKeys.accounts.notFound);
    }
  });

  it("validates ids", async () => {
    const { agent } = await signUp(app);
    const res = await agent.get("/api/accounts/not-an-id");
    expect(res.status).toBe(400);
    expect(res.body.errorCode).toBe(ErrorKeys.accounts.invalidId);
  });
});

describe("closing accounts", () => {
  it("refuses while there is money in the account", async () => {
    const { agent } = await signUp(app);
    const account = await openAccount(agent);
    await fund(account.id, 100);
    const res = await agent.delete(`/api/accounts/${account.id}`);
    expect(res.status).toBe(400);
    expect(res.body.errorCode).toBe(ErrorKeys.accounts.cannotDeleteNonZero);
    expect(await balanceOf(agent, account.id)).toBe(100);
  });

  it("closes an empty account but keeps it (and its history) in the database", async () => {
    const { agent } = await signUp(app);
    const account = await openAccount(agent);

    const res = await agent.delete(`/api/accounts/${account.id}`).expect(200);
    expect(res.body.data.status).toBe("closed");

    const open = await agent.get("/api/accounts").expect(200);
    expect(open.body.meta.total).toBe(0);
    const all = await agent.get("/api/accounts?includeClosed=true").expect(200);
    expect(all.body.data[0].status).toBe("closed");

    const again = await agent.delete(`/api/accounts/${account.id}`);
    expect(again.body.errorCode).toBe(ErrorKeys.accounts.alreadyClosed);
  });
});
