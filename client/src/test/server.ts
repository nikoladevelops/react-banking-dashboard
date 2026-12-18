import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import type { Account, PageMeta, SessionUser, Transaction } from "../types/api";

export const API = "http://localhost/api";

export const ok = <T>(data: T, meta?: PageMeta, init?: ResponseInit) =>
  HttpResponse.json({ success: true, data, ...(meta ? { meta } : {}) }, init);

export const fail = (
  status: number,
  errorCode: string,
  details?: { path: string; errorKey: string }[],
) =>
  HttpResponse.json(
    { success: false, errorCode, ...(details ? { details } : {}) },
    { status },
  );

export const page = <T>(
  items: T[],
  total = items.length,
  limit = 20,
  offset = 0,
) => ok(items, { limit, offset, total });

export const customer: SessionUser = {
  id: "u1",
  username: "maria",
  role: "user",
};
export const admin: SessionUser = {
  id: "a1",
  username: "admin",
  role: "admin",
};

export function makeAccount(overrides: Partial<Account> = {}): Account {
  return {
    id: "acc1",
    accountNumber: "BG18KSTR96611012345678",
    name: "Everyday",
    type: "current",
    currency: "EUR",
    balance: 125_050,
    pendingTransfers: 0,
    status: "active",
    owner: "u1",
    createdAt: "2026-01-10T10:00:00.000Z",
    updatedAt: "2026-01-10T10:00:00.000Z",
    ...overrides,
  };
}

export function makeTransaction(
  overrides: Partial<Transaction> = {},
): Transaction {
  return {
    id: "tx1",
    type: "transfer",
    fromAccountNumber: "BG18KSTR96611012345678",
    toAccountNumber: "BG47KSTR96611087654321",
    title: "Rent",
    amount: 50_000,
    currency: "EUR",
    status: "completed",
    direction: "outgoing",
    transactionDate: "2026-02-01T09:30:00.000Z",
    createdAt: "2026-02-01T09:30:00.000Z",
    updatedAt: "2026-02-01T09:30:00.000Z",
    ...overrides,
  };
}

/** Defaults for endpoints most screens touch; tests override what they care about. */
export const server = setupServer(
  http.get(`${API}/config`, () =>
    ok({
      largeTransferThresholdCents: 1_000_000,
      maxAccountsPerUser: 10,
      currencies: ["EUR", "USD", "GBP"],
    }),
  ),
  http.get(`${API}/auth/me`, () => fail(401, "auth.tokenMissing")),
  http.post(`${API}/auth/refresh`, () => fail(401, "auth.refreshTokenInvalid")),
  http.get(`${API}/accounts`, () => page([])),
  http.get(`${API}/transactions`, () => page([])),
);

export { http, HttpResponse };
