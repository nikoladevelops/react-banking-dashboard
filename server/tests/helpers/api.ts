import { randomUUID } from "node:crypto";
import type { Express } from "express";
import { Types } from "mongoose";
import request from "supertest";
import { createApp, type AppOptions } from "../../src/app.js";
import { Role } from "../../src/enums/role.enum.js";
import { AccountType } from "../../src/enums/account.enum.js";
import * as accountService from "../../src/services/accountService.js";
import { createUser } from "../../src/services/userService.js";
import type { UserContext } from "../../src/types/userContext.js";

export const PASSWORD = "Str0ng!pass";

export function testApp(options: AppOptions = {}): Express {
  return createApp({
    rateLimit: { authMax: 10_000, apiMax: 100_000, ...options.rateLimit },
  });
}

let counter = 0;

/**
 * A valid registration body; every call gets a unique username, email and EGN.
 * The username never contains the EGN's digits, so tests can assert that the
 * EGN does not leak into responses.
 */
export function registration(overrides: Record<string, unknown> = {}) {
  counter += 1;
  const handle = randomUUID().replace(/-/g, "").slice(0, 8);
  return {
    username: `user_${handle}`,
    password: PASSWORD,
    confirmPassword: PASSWORD,
    email: `${handle}@example.com`,
    egn: String(5_000_000_000 + counter * 7919),
    fullNameCyrillic: "Иван Петров",
    fullNameLatin: "Ivan Petrov",
    phone: "+359888123456",
    address: "1 Test Street, Sofia",
    ...overrides,
  };
}

export type Agent = ReturnType<typeof request.agent>;

/** Registers a user through the API and returns a cookie-carrying agent. */
export async function signUp(
  app: Express,
  overrides: Record<string, unknown> = {},
) {
  const body = registration(overrides);
  const agent = request.agent(app);
  const res = await agent.post("/api/auth/register").send(body).expect(201);
  const user = res.body.data as { id: string; username: string; role: string };
  return { agent, user, body };
}

/** Creates an admin directly in the database and signs them in. */
export async function signInAdmin(app: Express) {
  const body = registration();
  const created = await createUser({ ...stripConfirm(body), role: Role.ADMIN });
  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .send({ username: body.username, password: PASSWORD })
    .expect(200);
  const ctx: UserContext = {
    id: created._id.toString(),
    username: created.username,
    role: Role.ADMIN,
  };
  return { agent, user: ctx };
}

function stripConfirm(body: ReturnType<typeof registration>) {
  const { confirmPassword: _c, ...rest } = body;
  return rest;
}

export async function openAccount(
  agent: Agent,
  overrides: Record<string, unknown> = {},
): Promise<{
  id: string;
  accountNumber: string;
  balance: number;
  currency: string;
}> {
  const res = await agent
    .post("/api/accounts")
    .send({
      name: "Main",
      type: AccountType.CURRENT,
      currency: "EUR",
      ...overrides,
    })
    .expect(201);
  return res.body.data;
}

const systemAdmin: UserContext = {
  id: new Types.ObjectId().toString(),
  username: "test-admin",
  role: Role.ADMIN,
};

/** Puts money into an account the way the bank does: a recorded cash deposit. */
export async function fund(
  accountId: string,
  amountCents: number,
): Promise<void> {
  await accountService.depositCash(systemAdmin, accountId, {
    amountCents,
    title: "Test deposit",
  });
}

export async function balanceOf(
  agent: Agent,
  accountId: string,
): Promise<number> {
  const res = await agent.get(`/api/accounts/${accountId}`).expect(200);
  return res.body.data.balance;
}
