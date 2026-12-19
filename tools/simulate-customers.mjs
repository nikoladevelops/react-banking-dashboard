// Many customers and two admins using a running Kestrel Bank at the same time,
// through the same HTTP API the web app uses (nginx, API, MongoDB replica set).
//
// Every answer is recorded. At the end:
//   - each account's balance must equal what the answers say happened to it,
//   - money is conserved: the customers hold exactly what was deposited,
//   - no account is negative or still holds money for a pending transfer,
//   - one Idempotency-Key never produced two transfers,
//   - no pending transfer was reviewed twice (approve and reject race),
//   - of 30 parallel 5.00 transfers from an account with 100.00, exactly 20
//     succeed,
//   - and the bank's own ledger check agrees, also while the money moves.
//
// Usage, against the Docker stack (see "Simulate customers" in the README):
//   SEED_ADMIN_PASSWORD=... node tools/simulate-customers.mjs
// Settings (environment): BASE_URL (http://localhost:8080), SEED_ADMIN_USERNAME
// (admin), CUSTOMERS (40), ROUNDS (24 transfers each), SEED (1).
// Needs Node 22 or newer, and no packages. Exits with 1 if anything is wrong.
import { randomUUID } from "node:crypto";

const BASE = `${process.env.BASE_URL ?? "http://localhost:8080"}/api`;
const ADMIN = process.env.SEED_ADMIN_USERNAME ?? "admin";
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD;
const CUSTOMERS = Number(process.env.CUSTOMERS ?? 40);
const ROUNDS = Number(process.env.ROUNDS ?? 24);

// A small seeded generator, so a run can be repeated with SEED=n.
let state = Number(process.env.SEED ?? 1);
const random = () => (state = (state * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
const pick = (items) => items[Math.floor(random() * items.length)];
const decimal = (cents) => (cents / 100).toFixed(2);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const tally = new Map();
const count = (label) => tally.set(label, (tally.get(label) ?? 0) + 1);
const problems = [];
const fail = (message) => problems.push(message);
const label = (r) =>
  `${r.status}${r.replayed ? " replay" : ""}${r.code ? ` ${r.code}` : ""}`;

/** One person's browser: a cookie jar and JSON requests. No Origin header,
 * as from any non-browser client. */
class Session {
  constructor(name) {
    this.name = name;
    this.cookies = new Map();
    this.accounts = [];
  }

  async call(method, path, body, headers = {}) {
    const res = await fetch(BASE + path, {
      method,
      headers: {
        ...(body ? { "content-type": "application/json" } : {}),
        cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(";");
      const at = pair.indexOf("=");
      this.cookies.set(pair.slice(0, at), pair.slice(at + 1));
    }
    const json = await res.json().catch(() => ({}));
    if (res.status === 429) {
      // Not a finding: the stack protects itself from one busy address.
      throw new Error(
        "429 Too Many Requests: the rate limits are on. Set RATE_LIMIT_AUTH_MAX and RATE_LIMIT_API_MAX in .env, then run docker compose up -d (see the README).",
      );
    }
    return {
      status: res.status,
      code: json.errorCode,
      data: json.data,
      replayed: res.headers.get("idempotent-replayed") === "true",
    };
  }
}

// ---- The books, kept from the answers alone --------------------------------

const expected = new Map(); // account number -> cents
const add = (account, cents) =>
  expected.set(account, (expected.get(account) ?? 0) + cents);
const booked = new Set(); // transaction ids, so a replayed answer counts once
let deposited = 0;

function book(tx) {
  if (booked.has(tx.id)) return;
  booked.add(tx.id);
  if (tx.type === "deposit") {
    add(tx.toAccountNumber, tx.amount);
    deposited += tx.amount;
  } else if (tx.status === "completed") {
    add(tx.fromAccountNumber, -tx.amount);
    add(tx.toAccountNumber, tx.amount);
  } else if (tx.status === "pending") {
    add(tx.fromAccountNumber, -tx.amount); // held until reviewed
  }
}

const reviewed = new Map(); // transaction id -> "approved" | "rejected"
function review(tx, outcome) {
  if (reviewed.has(tx.id)) {
    fail(`transfer ${tx.id} was ${reviewed.get(tx.id)} and then ${outcome}`);
    return;
  }
  reviewed.set(tx.id, outcome);
  // Approval credits the receiver; rejection gives the hold back.
  if (outcome === "approved") add(tx.toAccountNumber, tx.amount);
  else add(tx.fromAccountNumber, tx.amount);
}

// ---- Requests ---------------------------------------------------------------

const TRANSFER_ANSWERS = new Set([
  "201",
  "200 replay",
  "400 transactions.insufficientBalance",
  "400 transactions.accountNotActive",
  "400 accounts.balanceLimitReached",
]);
const idsByKey = new Map();

async function transfer(person, from, to, cents, key = randomUUID()) {
  const body = {
    fromAccountNumber: from,
    toAccountNumber: to,
    amount: decimal(cents),
    title: "Simulated",
  };
  let r;
  // "Busy" (503) means nothing changed: retry with the same key, as the web
  // app does when the customer presses Send again in the same dialog.
  for (let attempt = 1; attempt <= 6; attempt++) {
    r = await person.call("POST", "/transactions", body, {
      "idempotency-key": key,
    });
    if (r.code !== "server.busy") break;
    count("transfer 503 server.busy, retried with the same key");
    await pause(50 * attempt);
  }
  count(`transfer ${label(r)}`);
  if (!TRANSFER_ANSWERS.has(label(r))) {
    fail(`${person.name}: transfer answered ${label(r)}`);
  }
  if (r.status < 300) {
    book(r.data);
    const ids = idsByKey.get(key) ?? new Set();
    ids.add(r.data.id);
    idsByKey.set(key, ids);
    if (ids.size > 1) fail(`one Idempotency-Key made ${ids.size} transfers`);
  }
  return r;
}

async function deposit(admin, account, euros, key = randomUUID()) {
  const r = await admin.call(
    "POST",
    `/admin/accounts/${account.id}/deposit`,
    { amount: euros, title: "Cash deposit" },
    { "idempotency-key": key },
  );
  count(`deposit ${label(r)}`);
  if (r.status >= 300) fail(`deposit answered ${label(r)}`);
  else book(r.data);
  return r;
}

const listOf = (r) => (Array.isArray(r.data) ? r.data : []);

// ---- The day ----------------------------------------------------------------

async function main() {
  if (!ADMIN_PASSWORD) throw new Error("Set SEED_ADMIN_PASSWORD.");
  const started = Date.now();
  const config = await new Session("guest").call("GET", "/config");
  const large = config.data.largeTransferThresholdCents;

  const admins = [new Session("admin A"), new Session("admin B")];
  for (const admin of admins) {
    const r = await admin.call("POST", "/auth/login", {
      username: ADMIN,
      password: ADMIN_PASSWORD,
    });
    if (r.status !== 200) throw new Error(`Admin sign-in: ${label(r)}`);
  }

  // 1. Everyone signs up at the same moment.
  const run = randomUUID().slice(0, 6);
  const people = await Promise.all(
    Array.from({ length: CUSTOMERS }, async (_, i) => {
      const person = new Session(`customer ${i}`);
      const password = "Sim!pass123";
      const r = await person.call("POST", "/auth/register", {
        username: `sim_${run}_${i}`,
        password,
        confirmPassword: password,
        email: `sim_${run}_${i}@example.com`,
        egn: String(7_000_000_000 + ((parseInt(run, 16) * 1000 + i) % 1e9)),
        fullNameCyrillic: "Иван Петров",
        fullNameLatin: "Ivan Petrov",
        phone: "+359888123456",
        address: "1 Test Street, Sofia",
      });
      if (r.status !== 201) throw new Error(`Sign-up: ${label(r)}`);
      return person;
    }),
  );

  // 2. Each opens two accounts at once; customer 0 asks for 14 at once and
  //    must get exactly 10, the limit.
  await Promise.all(
    people.map(async (person, i) => {
      const answers = await Promise.all(
        Array.from({ length: i === 0 ? 14 : 2 }, (_, k) =>
          person.call("POST", "/accounts", {
            name: `Account ${k + 1}`,
            type: "current",
            currency: "EUR",
          }),
        ),
      );
      for (const r of answers) {
        count(`open account ${label(r)}`);
        if (r.status === 201) person.accounts.push(r.data);
        else if (r.code !== "accounts.limitReached") {
          fail(`${person.name}: opening an account answered ${label(r)}`);
        }
      }
      for (const account of person.accounts)
        expected.set(account.accountNumber, 0);
    }),
  );
  if (people[0].accounts.length !== 10) {
    fail(
      `14 openings at once gave ${people[0].accounts.length} accounts; the limit is 10`,
    );
  }

  // 3. Cash for everyone. Half of the deposits are sent by both admins at
  //    once with one key (a double click): one deposit each time.
  await Promise.all(
    people.map(async (person) => {
      const account = person.accounts[0];
      if (random() < 0.5) {
        const key = randomUUID();
        const [a, b] = await Promise.all(
          admins.map((admin) => deposit(admin, account, "15000.00", key)),
        );
        if (a.data?.id !== b.data?.id)
          fail("a doubled deposit was booked twice");
      } else {
        await deposit(pick(admins), account, "15000.00");
      }
    }),
  );

  // 4. The busy part. Customers send transfers, three at a time: small ones,
  //    large ones that wait for review, ones far beyond their balance, and
  //    double clicks. Meanwhile both admins review the same transfers at the
  //    same moment (one approves, one rejects), freeze and unfreeze accounts,
  //    and run the ledger check.
  const allAccounts = people.flatMap((p) =>
    p.accounts.map((a) => a.accountNumber),
  );
  let customersDone = false;

  const customer = async (person) => {
    for (let sent = 0; sent < ROUNDS; sent += 3) {
      await Promise.all(
        [1, 2, 3].map(async () => {
          const from = pick(person.accounts).accountNumber;
          const to = pick(allAccounts);
          if (to === from) return;
          const roll = random();
          const cents =
            roll < 0.1
              ? large + Math.floor(random() * 200_000)
              : roll < 0.2
                ? 9_000_000
                : 1 + Math.floor(random() * 300_000);
          if (random() < 0.15) {
            const key = randomUUID();
            await Promise.all(
              [1, 2, 3].map(() => transfer(person, from, to, cents, key)),
            );
          } else {
            await transfer(person, from, to, cents);
          }
        }),
      );
    }
  };

  const admin = async (me) => {
    while (!customersDone) {
      const roll = random();
      if (roll < 0.5) {
        const pending = listOf(
          await me.call("GET", "/admin/transactions/pending?limit=20"),
        );
        for (const tx of pending) {
          const [approve, reject] = await Promise.all([
            admins[0].call("POST", `/admin/transactions/${tx.id}/approve`),
            admins[1].call("POST", `/admin/transactions/${tx.id}/reject`, {
              reason: "Simulated review",
            }),
          ]);
          count(`approve ${label(approve)}`);
          count(`reject ${label(reject)}`);
          if (approve.status === 200) review(tx, "approved");
          if (reject.status === 200) review(tx, "rejected");
          for (const r of [approve, reject]) {
            const fine =
              r.status === 200 ||
              r.code === "transactions.notPending" ||
              r.code === "transactions.accountNotActive";
            if (!fine) fail(`a review answered ${label(r)}`);
          }
        }
      } else if (roll < 0.75) {
        const account = pick(pick(people).accounts);
        for (const status of ["frozen", "active"]) {
          const r = await me.call(
            "PATCH",
            `/admin/accounts/${account.id}/status`,
            { status },
          );
          count(`set ${status} ${label(r)}`);
          if (r.status >= 500) fail(`setting ${status} answered ${label(r)}`);
          await pause(20);
        }
      } else {
        const r = await me.call("GET", "/admin/reconciliation");
        count(`ledger check ${label(r)}`);
        if (r.data?.ok !== true)
          fail(`the ledger check failed while money moved`);
      }
    }
  };

  const staff = Promise.all(admins.map(admin));
  await Promise.all(people.map(customer));
  customersDone = true;
  await staff;

  // 5. Overdraft race: a new account with exactly 100.00 sends 30 transfers
  //    of 5.00 at once. Exactly 20 can succeed.
  const racer = people[1];
  const opened = await racer.call("POST", "/accounts", {
    name: "Race",
    type: "current",
    currency: "EUR",
  });
  const pot = opened.data;
  expected.set(pot.accountNumber, 0);
  await deposit(admins[0], pot, "100.00");
  const target = people[2].accounts[0].accountNumber;
  const rush = await Promise.all(
    Array.from({ length: 30 }, () =>
      transfer(racer, pot.accountNumber, target, 500),
    ),
  );
  const succeeded = rush.filter((r) => r.status === 201).length;
  if (succeeded !== 20)
    fail(`overdraft race: ${succeeded} of 30 succeeded, not 20`);

  // 6. Review what is still waiting, so every balance is final.
  for (
    let pending;
    (pending = listOf(
      await admins[0].call("GET", "/admin/transactions/pending?limit=50"),
    )).length;
  ) {
    for (const tx of pending) {
      const approve = await admins[0].call(
        "POST",
        `/admin/transactions/${tx.id}/approve`,
      );
      if (approve.status === 200) {
        review(tx, "approved");
        continue;
      }
      const reject = await admins[0].call(
        "POST",
        `/admin/transactions/${tx.id}/reject`,
        {
          reason: "End of day",
        },
      );
      if (reject.status === 200) review(tx, "rejected");
      else fail(`could not settle ${tx.id}: ${label(reject)}`);
    }
  }

  // 7. Every balance against the books, then the bank's own check.
  let held = 0;
  for (const person of people) {
    for (const account of listOf(
      await person.call("GET", "/accounts?limit=50"),
    )) {
      held += account.balance;
      const want = expected.get(account.accountNumber) ?? 0;
      if (account.balance !== want) {
        fail(
          `${account.accountNumber}: balance ${account.balance}, the answers say ${want}`,
        );
      }
      if (account.balance < 0) fail(`${account.accountNumber} is negative`);
      if (account.pendingTransfers)
        fail(`${account.accountNumber} still holds money`);
    }
  }
  if (held !== deposited)
    fail(`deposited ${deposited} cents, accounts hold ${held}`);
  const ledger = await admins[0].call("GET", "/admin/reconciliation");
  if (ledger.data?.ok !== true) fail("the final ledger check failed");

  // ---- Report ---------------------------------------------------------------
  const requests = [...tally.values()].reduce((a, b) => a + b, 0);
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  console.log(
    `${CUSTOMERS} customers and 2 admins, ${requests} requests in ${seconds} s\n`,
  );
  for (const [what, n] of [...tally].sort((a, b) => b[1] - a[1])) {
    console.log(`${String(n).padStart(6)}  ${what}`);
  }
  console.log(`
Large transfers reviewed (two admins racing, then end of day): ${reviewed.size}
Overdraft race: ${succeeded} of 30 transfers of 5.00 from 100.00 went through
Deposited ${decimal(deposited)} EUR; the customers hold ${decimal(held)} EUR
Ledger check: ${ledger.data?.ok ? "ok" : "FAILED"} (${ledger.data?.checkedAccounts} accounts, ${ledger.data?.checkedTransactions} transactions)`);

  if (problems.length > 0) {
    console.log(`\n${problems.length} PROBLEM(S):`);
    for (const problem of problems.slice(0, 40)) console.log(`  ${problem}`);
    process.exit(1);
  }
  console.log(
    "\nAll good: every balance matches the answers, and no money was created or lost.",
  );
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
