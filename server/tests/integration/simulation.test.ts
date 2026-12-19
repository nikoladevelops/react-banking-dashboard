/**
 * A seeded, randomized simulation of a busy bank. Customers transfer money,
 * double-click, retry, open and close accounts, while admins book deposits
 * (double-clicking too), approve and reject large transfers against each
 * other, freeze accounts, block users, delete applicants and run the ledger
 * check, all at the same time, against the real API and a real replica set.
 *
 * Every response is recorded, and the run is graded three ways:
 *
 *  1. Every response is one the API may give: no 5xx, no surprising codes.
 *  2. The responses tell the truth. Replaying them (201 = it happened,
 *     4xx = nothing happened, approve/reject 200 = money moved) predicts
 *     every balance, every pending counter and every stored transaction,
 *     exactly.
 *  3. The database invariants hold, the ledger check passed every time it
 *     ran during the day, and every money movement has one audit entry.
 *
 * A failure names its seed. Reproduce it with SIM_SEED=<seed>; run more and
 * longer days with SIM_SEEDS=20 SIM_STEPS=80.
 */
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ErrorKeys } from "../../src/constants/errorKeys.js";
import { AuditAction } from "../../src/enums/audit.enum.js";
import Account from "../../src/models/Account.js";
import AuditLog from "../../src/models/AuditLog.js";
import Transaction from "../../src/models/Transaction.js";
import { transactionStats } from "../../src/utils/db.js";
import {
  PASSWORD,
  signInAdmin,
  signUp,
  testApp,
  type Agent,
} from "../helpers/api.js";
import { useTestDatabase } from "../helpers/db.js";
import { expectMoneyInvariants } from "../helpers/invariants.js";

useTestDatabase();
const app = testApp();

const SEEDS = process.env.SIM_SEED
  ? [Number(process.env.SIM_SEED)]
  : Array.from({ length: Number(process.env.SIM_SEEDS ?? 4) }, (_, i) => i + 1);
const STEPS = Number(process.env.SIM_STEPS ?? 40);
const CUSTOMERS = 8;
const APPLICANTS = 2;
const ADMINS = 3;
const LARGE = 10_000_00; // LARGE_TRANSFER_THRESHOLD_CENTS in tests/helpers/env.ts

// ---- Randomness that can be replayed ------------------------------------------

class Random {
  private state: number;
  constructor(seed: number) {
    this.state = seed >>> 0 || 1;
  }
  /** mulberry32: tiny, fast, and good enough to pick test moves. */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
  pick<T>(items: readonly T[]): T | undefined {
    return items.length ? items[this.int(0, items.length - 1)] : undefined;
  }
  weighted<T>(entries: readonly (readonly [T, number])[]): T {
    let roll = this.next() * entries.reduce((sum, [, w]) => sum + w, 0);
    for (const [value, weight] of entries) {
      roll -= weight;
      if (roll < 0) return value;
    }
    return entries[entries.length - 1]![0];
  }
}

// ---- What the clients know and what they were told ------------------------------

interface SimAccount {
  id: string;
  accountNumber: string;
  currency: string;
}

interface Person {
  name: string;
  agent: Agent;
  id: string;
  username: string;
  accounts: SimAccount[];
}

interface MoneyRequest {
  fromAccountNumber?: string;
  toAccountNumber: string;
  amountCents: number;
}

interface TxView {
  id: string;
  type: string;
  status: string;
  amount: number;
  fromAccountNumber?: string;
  toAccountNumber: string;
}

type Op =
  | "transfer"
  | "deposit"
  | "approve"
  | "reject"
  | "openAccount"
  | "closeAccount"
  | "rename"
  | "setStatus"
  | "block"
  | "unblock"
  | "deleteUser"
  | "reconcile"
  | "read";

interface Outcome {
  actor: string;
  op: Op;
  status: number;
  code?: string;
  replayed: boolean;
  key?: string;
  /** What was asked for, to compare with what was done. */
  sent?: MoneyRequest;
  /** For deliberate replays: the transaction they must return (or "changed"). */
  replayOf?: { id: string; changed: boolean };
  tx?: TxView;
}

const T = ErrorKeys.transactions;
const A = ErrorKeys.accounts;
const U = ErrorKeys.users;
const blocked = ErrorKeys.auth.accountBlocked;
// A block ends the customer's session for good; after an unblock their old
// session is refused until they sign in again (which they then do).
const ended = ErrorKeys.auth.sessionEnded;
const busy = ErrorKeys.server.busy;

/** Every (status, errorCode) each operation may answer with. */
const ALLOWED: Record<Op, Record<number, readonly (string | undefined)[]>> = {
  transfer: {
    200: [undefined], // replays only, checked below
    201: [undefined],
    400: [
      T.insufficientBalance,
      T.accountNotActive,
      T.currencyConversionImpossible,
      A.balanceLimitReached,
    ],
    401: [ended],
    403: [blocked],
    422: [T.idempotencyKeyReused], // deliberate changed replays only
    503: [busy],
  },
  deposit: {
    200: [undefined],
    201: [undefined],
    400: [A.notActive, A.balanceLimitReached],
    503: [busy],
  },
  approve: {
    200: [undefined],
    400: [T.notPending, T.accountNotActive],
    503: [busy],
  },
  reject: { 200: [undefined], 400: [T.notPending], 503: [busy] },
  openAccount: {
    201: [undefined],
    401: [ErrorKeys.auth.tokenInvalid, ended], // tokenInvalid: a deleted applicant
    403: [blocked],
    409: [A.limitReached],
    503: [busy],
  },
  closeAccount: {
    200: [undefined],
    400: [A.alreadyClosed, A.notActive, A.cannotDeleteNonZero],
    401: [ended],
    403: [blocked],
    409: [A.hasPendingTransfers],
    503: [busy],
  },
  rename: {
    200: [undefined],
    400: [A.alreadyClosed],
    401: [ended],
    403: [blocked],
  },
  setStatus: { 200: [undefined], 400: [A.alreadyClosed], 503: [busy] },
  block: { 200: [undefined], 400: [U.userAlreadyBlocked], 503: [busy] },
  unblock: { 200: [undefined], 400: [U.userAlreadyActive], 503: [busy] },
  deleteUser: {
    200: [undefined],
    404: [U.userNotFound],
    409: [U.hasAccounts],
    503: [busy],
  },
  reconcile: { 200: [undefined] },
  read: { 200: [undefined], 401: [ended], 403: [blocked] },
};

const decimal = (amountCents: number) => (amountCents / 100).toFixed(2);

type HttpCall = PromiseLike<{
  status: number;
  body: unknown;
  headers: Record<string, string>;
}>;

class Simulation {
  readonly outcomes: Outcome[] = [];
  readonly customers: Person[] = [];
  readonly applicants: Person[] = [];
  readonly admins: Person[] = [];
  readonly accounts: SimAccount[] = [];
  /** Successful keyed transfers, to be retried later like a flaky network would. */
  readonly done: {
    customer: Person;
    key: string;
    body: Record<string, string>;
    sent: MoneyRequest;
    id: string;
  }[] = [];
  readonly failedLedgerChecks: unknown[] = [];

  constructor(readonly seed: number) {}

  private async call(
    actor: string,
    op: Op,
    request: HttpCall,
    extra: Partial<Outcome> = {},
  ): Promise<{ outcome: Outcome; data: unknown }> {
    const res = await request;
    const body = (res.body ?? {}) as { errorCode?: string; data?: unknown };
    const outcome: Outcome = {
      actor,
      op,
      status: res.status,
      replayed: res.headers["idempotent-replayed"] === "true",
      ...(body.errorCode ? { code: body.errorCode } : {}),
      ...extra,
    };
    const isMoney = ["transfer", "deposit", "approve", "reject"].includes(op);
    if (isMoney && res.status < 300) outcome.tx = body.data as TxView;
    this.outcomes.push(outcome);
    if (body.errorCode === ended) {
      // As a real customer would: sign in again. While still blocked this
      // fails, and the next request ends up here again.
      const person = [...this.customers, ...this.applicants].find(
        (p) => p.name === actor,
      );
      await person?.agent
        .post("/api/auth/login")
        .send({ username: person.username, password: PASSWORD });
    }
    return { outcome, data: body.data };
  }

  // ---- The day ------------------------------------------------------------------

  async run(): Promise<void> {
    const random = new Random(this.seed);
    await this.openBank(random);

    const actors = [
      ...this.customers.map((p) => ({
        steps: STEPS,
        step: (r: Random) => this.customerStep(p, r),
      })),
      ...this.admins.map((p) => ({
        steps: STEPS,
        step: (r: Random) => this.adminStep(p, r),
      })),
      ...this.applicants.map((p) => ({
        steps: 3,
        step: (r: Random) => this.applicantStep(p, r),
      })),
    ];
    await Promise.all(
      actors.map(async (actor, index) => {
        // Each actor has its own stream, so its moves do not depend on timing.
        const own = new Random(this.seed * 1_000 + index);
        for (let step = 0; step < actor.steps; step++) {
          if (own.chance(0.3)) await pause(own.int(0, 5));
          await actor.step(own);
        }
      }),
    );
  }

  private async openBank(random: Random): Promise<void> {
    for (let i = 0; i < ADMINS; i++) {
      const { agent, user } = await signInAdmin(app);
      this.admins.push({
        name: `admin${i}`,
        agent,
        id: user.id,
        username: user.username,
        accounts: [],
      });
    }
    for (let i = 0; i < CUSTOMERS + APPLICANTS; i++) {
      const { agent, user } = await signUp(app);
      const applicant = i >= CUSTOMERS;
      const person: Person = {
        name: applicant ? `applicant${i - CUSTOMERS}` : `customer${i}`,
        agent,
        id: user.id,
        username: user.username,
        accounts: [],
      };
      (applicant ? this.applicants : this.customers).push(person);
      if (applicant) continue;
      for (let n = random.int(1, 3); n > 0; n--) {
        // Mostly euros, so most transfers can go through; a few others for currency checks.
        await this.openAccount(
          person,
          random.chance(0.8) ? "EUR" : random.pick(["USD", "GBP"])!,
        );
      }
    }
    for (const account of [...this.accounts]) {
      await this.deposit(
        this.admins[0]!,
        account,
        random.int(5_000_00, 40_000_00),
        random,
        false,
      );
    }
  }

  // ---- Customers ------------------------------------------------------------------

  private async openAccount(person: Person, currency: string): Promise<void> {
    const { outcome, data } = await this.call(
      person.name,
      "openAccount",
      person.agent
        .post("/api/accounts")
        .send({ name: "Sim", type: "current", currency }),
    );
    if (outcome.status === 201) {
      const { id, accountNumber } = data as SimAccount;
      const account = { id, accountNumber, currency };
      person.accounts.push(account);
      this.accounts.push(account);
    }
  }

  private sendTransfer(
    person: Person,
    body: Record<string, string>,
    sent: MoneyRequest,
    key: string | undefined,
    replayOf?: Outcome["replayOf"],
  ) {
    const req = person.agent.post("/api/transactions").send(body);
    if (key) req.set("Idempotency-Key", key);
    return this.call(person.name, "transfer", req, {
      sent,
      ...(key ? { key } : {}),
      ...(replayOf ? { replayOf } : {}),
    });
  }

  async customerStep(person: Person, random: Random): Promise<void> {
    const move = random.weighted([
      ["transfer", 40],
      ["large", 12],
      ["doubleSubmit", 10],
      ["replay", 6],
      ["replayChanged", 2],
      ["open", 4],
      ["close", 3],
      ["drainAndClose", 4],
      ["rename", 3],
      ["read", 6],
    ] as const);
    const own = random.pick(person.accounts);
    // Mostly to an account that can take the currency; sometimes not, on purpose.
    const recipient = () =>
      random.pick(
        this.accounts.filter(
          (a) =>
            a !== own && (random.chance(0.1) || a.currency === own?.currency),
        ),
      );

    switch (move) {
      case "transfer":
      case "large":
      case "doubleSubmit": {
        const to = recipient();
        if (!own || !to) return;
        const amountCents =
          move === "large"
            ? random.int(LARGE, LARGE + 3_000_00)
            : random.int(1, 400_00);
        const sent = {
          fromAccountNumber: own.accountNumber,
          toAccountNumber: to.accountNumber,
          amountCents,
        };
        const body = {
          fromAccountNumber: own.accountNumber,
          toAccountNumber: to.accountNumber,
          amount: decimal(amountCents),
          title: `sim ${move}`,
        };
        // Like the web client, most requests carry a key; API users may not.
        const key = random.chance(0.85) ? `sim-${randomUUID()}` : undefined;
        const copies = move === "doubleSubmit" && key ? random.int(2, 3) : 1;
        const results = await Promise.all(
          Array.from({ length: copies }, () =>
            this.sendTransfer(person, body, sent, key),
          ),
        );
        const created = results.find((r) => r.outcome.status === 201)?.outcome
          .tx;
        if (created && key)
          this.done.push({ customer: person, key, body, sent, id: created.id });
        return;
      }
      case "replay":
      case "replayChanged": {
        const earlier = random.pick(
          this.done.filter((d) => d.customer === person),
        );
        if (!earlier) return;
        const changed = move === "replayChanged";
        const amountCents = earlier.sent.amountCents + (changed ? 1 : 0);
        await this.sendTransfer(
          person,
          { ...earlier.body, amount: decimal(amountCents) },
          { ...earlier.sent, amountCents },
          earlier.key,
          { id: earlier.id, changed },
        );
        return;
      }
      case "drainAndClose": {
        // "Move everything out and close it", while money may still be arriving.
        const to = recipient();
        if (!own || !to) return;
        const res = await person.agent.get(`/api/accounts/${own.id}`);
        const balance = (res.body.data?.balance ?? 0) as number;
        if (balance > 0 && balance < LARGE) {
          const sent = {
            fromAccountNumber: own.accountNumber,
            toAccountNumber: to.accountNumber,
            amountCents: balance,
          };
          await this.sendTransfer(
            person,
            {
              fromAccountNumber: own.accountNumber,
              toAccountNumber: to.accountNumber,
              amount: decimal(balance),
              title: "sim drain",
            },
            sent,
            `sim-${randomUUID()}`,
          );
        }
        await this.call(
          person.name,
          "closeAccount",
          person.agent.delete(`/api/accounts/${own.id}`),
        );
        return;
      }
      case "open":
        await this.openAccount(
          person,
          random.pick(["EUR", "EUR", "EUR", "USD", "GBP"])!,
        );
        return;
      case "close":
        if (own)
          await this.call(
            person.name,
            "closeAccount",
            person.agent.delete(`/api/accounts/${own.id}`),
          );
        return;
      case "rename":
        if (own)
          await this.call(
            person.name,
            "rename",
            person.agent
              .patch(`/api/accounts/${own.id}`)
              .send({ name: `Renamed ${random.int(1, 99)}` }),
          );
        return;
      case "read":
        await this.call(
          person.name,
          "read",
          person.agent.get("/api/accounts?limit=50"),
        );
        await this.call(
          person.name,
          "read",
          person.agent.get("/api/transactions?limit=20"),
        );
        return;
    }
  }

  async applicantStep(person: Person, random: Random): Promise<void> {
    await pause(random.int(0, 40));
    await this.openAccount(person, random.pick(["EUR", "USD"])!);
  }

  // ---- Admins ---------------------------------------------------------------------

  private async deposit(
    admin: Person,
    account: SimAccount,
    amountCents: number,
    random: Random,
    doubleClick = random.chance(0.3),
  ): Promise<void> {
    const key = `dep-${randomUUID()}`;
    const sent = { toAccountNumber: account.accountNumber, amountCents };
    await Promise.all(
      Array.from({ length: doubleClick ? 2 : 1 }, () =>
        this.call(
          admin.name,
          "deposit",
          admin.agent
            .post(`/api/admin/accounts/${account.id}/deposit`)
            .set("Idempotency-Key", key)
            .send({ amount: decimal(amountCents), title: "Cash" }),
          { key, sent },
        ),
      ),
    );
  }

  async adminStep(admin: Person, random: Random): Promise<void> {
    const move = random.weighted([
      ["deposit", 20],
      ["approve", 22],
      ["reject", 12],
      ["freeze", 4],
      ["unfreeze", 10],
      ["block", 2],
      ["unblock", 6],
      ["deleteApplicant", 3],
      ["reconcile", 8],
      ["stats", 4],
    ] as const);

    switch (move) {
      case "deposit": {
        const account = random.pick(this.accounts);
        if (account)
          await this.deposit(
            admin,
            account,
            random.int(1_00, 3_000_00),
            random,
          );
        return;
      }
      case "approve":
      case "reject": {
        const pending = await admin.agent.get(
          "/api/admin/transactions/pending?limit=50",
        );
        const tx = random.pick((pending.body.data ?? []) as { id: string }[]);
        if (!tx) return;
        // Sometimes two admins click the same transfer at once.
        const reviews = random.chance(0.25)
          ? [admin, random.pick(this.admins)!]
          : [admin];
        await Promise.all(
          reviews.map((reviewer) =>
            this.call(
              reviewer.name,
              move,
              move === "approve"
                ? reviewer.agent.post(
                    `/api/admin/transactions/${tx.id}/approve`,
                  )
                : reviewer.agent
                    .post(`/api/admin/transactions/${tx.id}/reject`)
                    .send({ reason: "Simulated review" }),
            ),
          ),
        );
        return;
      }
      case "freeze":
      case "unfreeze": {
        const account = random.pick(this.accounts);
        if (account)
          await this.call(
            admin.name,
            "setStatus",
            admin.agent
              .patch(`/api/admin/accounts/${account.id}/status`)
              .send({ status: move === "freeze" ? "frozen" : "active" }),
          );
        return;
      }
      case "block":
      case "unblock": {
        const customer = random.pick(this.customers);
        if (customer)
          await this.call(
            admin.name,
            move,
            admin.agent.patch(`/api/users/${move}/${customer.username}`),
          );
        return;
      }
      case "deleteApplicant": {
        const applicant = random.pick(this.applicants);
        if (applicant)
          await this.call(
            admin.name,
            "deleteUser",
            admin.agent.delete(`/api/users/${applicant.id}`),
          );
        return;
      }
      case "reconcile": {
        const { outcome, data } = await this.call(
          admin.name,
          "reconcile",
          admin.agent.get("/api/admin/reconciliation"),
        );
        if (outcome.status === 200 && !(data as { ok: boolean }).ok)
          this.failedLedgerChecks.push(data);
        return;
      }
      case "stats":
        await this.call(
          admin.name,
          "read",
          admin.agent.get("/api/admin/stats"),
        );
        return;
    }
  }
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---- Grading ----------------------------------------------------------------------

function describeOutcome(o: Outcome): string {
  return `${o.actor} ${o.op} → ${o.status}${o.code ? ` ${o.code}` : ""}${o.replayed ? " (replayed)" : ""}`;
}

/** 1. Only allowed answers; replays and idempotency keys behave. */
function checkResponses(sim: Simulation, problems: string[]): void {
  for (const o of sim.outcomes) {
    if (!ALLOWED[o.op][o.status]?.includes(o.code))
      problems.push(`unexpected: ${describeOutcome(o)}`);

    const isMoney = o.op === "transfer" || o.op === "deposit";
    if (isMoney && o.status === 200 && !o.replayed)
      problems.push(`200 that is not a replay: ${describeOutcome(o)}`);
    if (o.status === 201 && o.replayed)
      problems.push(`201 marked as replay: ${describeOutcome(o)}`);
    if (o.status === 422 && !o.replayOf?.changed)
      problems.push(
        `key reuse reported for an honest request: ${describeOutcome(o)}`,
      );

    if (o.replayOf) {
      const ok = o.replayOf.changed
        ? o.status === 422 || o.status === 403
        : (o.status === 200 && o.tx?.id === o.replayOf.id) || o.status === 403;
      if (!ok)
        problems.push(
          `retry of ${o.replayOf.id}${o.replayOf.changed ? " (changed)" : ""}: ${describeOutcome(o)}`,
        );
    }

    // What was done is what was asked for.
    if (isMoney && o.tx && o.sent && !o.replayOf?.changed) {
      const { tx, sent } = o;
      if (
        tx.amount !== sent.amountCents ||
        tx.toAccountNumber !== sent.toAccountNumber ||
        (sent.fromAccountNumber &&
          tx.fromAccountNumber !== sent.fromAccountNumber)
      )
        problems.push(`${o.op} ${tx.id} does not match its request`);
    }
  }

  const byKey = new Map<string, Outcome[]>();
  for (const o of sim.outcomes)
    if (o.key && o.status < 300)
      byKey.set(o.key, [...(byKey.get(o.key) ?? []), o]);
  for (const [key, outcomes] of byKey) {
    const created = outcomes.filter((o) => o.status === 201).length;
    const ids = new Set(outcomes.map((o) => o.tx?.id));
    if (created > 1)
      problems.push(`key ${key} created ${created} transactions`);
    if (ids.size > 1)
      problems.push(`key ${key} answered with different transactions`);
  }
}

/** 2. Replaying the responses predicts the database exactly. */
async function checkResponsesTellTheTruth(
  sim: Simulation,
  problems: string[],
): Promise<void> {
  const balance = new Map<string, number>();
  const pending = new Map<string, number>();
  const bump = (
    map: Map<string, number>,
    key: string | undefined,
    by: number,
  ) => {
    if (key) map.set(key, (map.get(key) ?? 0) + by);
  };
  const created = new Map<string, TxView>();
  const reviewed = new Map<string, Outcome[]>();

  for (const o of sim.outcomes) {
    const tx = o.tx;
    if (!tx || o.replayed) continue;
    if (o.status === 201) {
      created.set(tx.id, tx);
      bump(balance, tx.fromAccountNumber, -tx.amount);
      if (tx.status === "completed")
        bump(balance, tx.toAccountNumber, tx.amount);
      else {
        bump(pending, tx.fromAccountNumber, 1);
        bump(pending, tx.toAccountNumber, 1);
      }
    }
    if ((o.op === "approve" || o.op === "reject") && o.status === 200) {
      reviewed.set(tx.id, [...(reviewed.get(tx.id) ?? []), o]);
      bump(
        balance,
        o.op === "approve" ? tx.toAccountNumber : tx.fromAccountNumber,
        tx.amount,
      );
      bump(pending, tx.fromAccountNumber, -1);
      bump(pending, tx.toAccountNumber, -1);
    }
  }

  for (const account of await Account.find().lean()) {
    const n = account.accountNumber;
    if (account.balance !== (balance.get(n) ?? 0))
      problems.push(
        `${n}: balance ${account.balance}, the responses add up to ${balance.get(n) ?? 0}`,
      );
    if ((account.pendingTransfers ?? 0) !== (pending.get(n) ?? 0))
      problems.push(
        `${n}: ${account.pendingTransfers} pending, the responses say ${pending.get(n) ?? 0}`,
      );
  }

  const stored = await Transaction.find().lean();
  for (const tx of stored) {
    const id = tx._id.toString();
    if (!created.has(id))
      problems.push(`transaction ${id} exists, but no response created it`);
    const reviews = reviewed.get(id) ?? [];
    if (reviews.length > 1)
      problems.push(`transaction ${id} was reviewed ${reviews.length} times`);
    const expected =
      reviews[0]?.op === "approve"
        ? "completed"
        : reviews[0]?.op === "reject"
          ? "rejected"
          : created.get(id)?.status;
    if (tx.status !== expected)
      problems.push(
        `transaction ${id} is ${tx.status}, the responses say ${expected}`,
      );
  }
  if (stored.length !== created.size)
    problems.push(
      `${stored.length} transactions stored, ${created.size} created by responses`,
    );
}

/** 3. Every money movement and admin action left exactly one audit entry. */
async function checkAuditTrail(
  sim: Simulation,
  problems: string[],
): Promise<void> {
  const counts = new Map(
    (
      await AuditLog.aggregate<{ _id: string; n: number }>([
        { $group: { _id: "$action", n: { $sum: 1 } } },
      ])
    ).map((r) => [r._id, r.n]),
  );
  const succeeded = (op: Op, status = 200) =>
    sim.outcomes.filter(
      (o) => o.op === op && o.status === status && !o.replayed,
    ).length;

  const expectations: [AuditAction, number][] = [
    [AuditAction.DEPOSIT_BOOKED, succeeded("deposit", 201)],
    [AuditAction.TRANSFER_APPROVED, succeeded("approve")],
    [AuditAction.TRANSFER_REJECTED, succeeded("reject")],
    [AuditAction.USER_BLOCKED, succeeded("block")],
    [AuditAction.USER_UNBLOCKED, succeeded("unblock")],
    [AuditAction.USER_DELETED, succeeded("deleteUser")],
  ];
  for (const [action, expected] of expectations) {
    if ((counts.get(action) ?? 0) !== expected)
      problems.push(
        `${counts.get(action) ?? 0} "${action}" audit entries for ${expected} successful requests`,
      );
  }
}

function summary(sim: Simulation, retries: number): string {
  const tally = new Map<string, number>();
  for (const o of sim.outcomes) {
    const reason = o.code ? ` ${o.code.split(".").pop()}` : "";
    const label = `${o.op} ${o.status}${o.replayed ? " replay" : reason}`;
    tally.set(label, (tally.get(label) ?? 0) + 1);
  }
  const top = [...tally]
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${k}×${v}`);
  return `seed ${sim.seed}: ${sim.outcomes.length} requests, ${retries} transaction retries after write conflicts | ${top.join(", ")}`;
}

describe("a simulated busy day at the bank", () => {
  it.each(SEEDS)(
    "seed %i: every answer is true and every cent accounted for",
    async (seed) => {
      const retriesBefore = transactionStats.retried;
      const sim = new Simulation(seed);
      await sim.run();

      const problems: string[] = [];
      checkResponses(sim, problems);
      await checkResponsesTellTheTruth(sim, problems);
      await checkAuditTrail(sim, problems);
      if (sim.failedLedgerChecks.length)
        problems.push(
          `ledger check failed during the day: ${JSON.stringify(sim.failedLedgerChecks[0])}`,
        );

      const busyAnswers = sim.outcomes.filter((o) => o.status === 503).length;
      if (busyAnswers > sim.outcomes.length * 0.02)
        problems.push(`${busyAnswers} busy answers`);

      const { agent } = sim.admins[0]!;
      const final = await agent.get("/api/admin/reconciliation").expect(200);
      if (!final.body.data.ok)
        problems.push(`final ledger check: ${JSON.stringify(final.body.data)}`);

      console.info(summary(sim, transactionStats.retried - retriesBefore));
      expect(problems, `seed ${seed} (rerun with SIM_SEED=${seed})`).toEqual(
        [],
      );
      await expectMoneyInvariants();
    },
    180_000,
  );
});
