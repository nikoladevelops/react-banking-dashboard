# Kestrel Bank

[![CI](https://github.com/nikoladevelops/react-banking-dashboard/actions/workflows/ci.yml/badge.svg)](https://github.com/nikoladevelops/react-banking-dashboard/actions/workflows/ci.yml)

A full-stack online banking app: customers open accounts and send money, and
admins book cash deposits, approve large transfers and audit the ledger.
React 19 + TypeScript on the front, Express 5 + MongoDB behind it.

The focus is on the parts a real bank cannot get wrong: **money is never
created or lost, even under concurrent requests**, retries never pay twice,
and personal data is encrypted at rest.

![Customer dashboard](docs/screenshots/dashboard.png)

| New transfer | Admin dashboard | Bulgarian, dark theme |
| --- | --- | --- |
| ![Transfer form](docs/screenshots/transfer.png) | ![Admin dashboard](docs/screenshots/admin.png) | ![Bulgarian dark theme](docs/screenshots/dashboard-bg-dark.png) |

## Highlights

**Money movement**

- Balances are integers in cents; amounts are parsed from strings, never floats.
- A transfer debits with one conditional update (`balance >= amount`) and
  credits the recipient inside a MongoDB transaction together with the
  transaction record: all of it happens, or none of it.
- **Built for concurrency**: every race a bank can hit (double clicks, two
  admins approving one transfer, closing an account while money arrives…) has
  a mechanism and a test, listed in
  [How money stays correct](#how-money-stays-correct). A randomized simulation
  of a busy day grades every response against the database.
- Every balance can be recomputed from history:
  `GET /api/admin/reconciliation` proves, from one consistent snapshot, that
  nothing was created or lost.
- `Idempotency-Key` header on transfers and deposits: a double click or a
  retry after a timeout returns the original instead of moving money again.
- Four-eyes rule: transfers of 10,000 or more wait for an admin's approval.
  The money is held from the sender meanwhile, and an admin cannot approve
  their own transfer.
- Money only enters through an admin's recorded cash deposit. Accounts are
  closed, never deleted, so history stays readable.
- The database guards itself too: JSON-schema validators refuse a negative or
  fractional balance even from code that skips every check.

**Security**

- Short-lived access token (15 min) plus a rotating refresh token in `httpOnly`,
  `SameSite=strict` cookies. Reusing an old refresh token revokes the whole
  session family (theft detection). The client refreshes silently, with one
  refresh for any number of parallel requests.
- Every request body, query and route param is validated with strict zod
  schemas: unknown fields are rejected, which closes mass assignment
  (`{"balance": 999999}`) and NoSQL operator injection.
- Lockout after repeated failed logins, rate limiting, helmet headers and a
  10 kB JSON limit. Users are re-checked on every request, so blocking someone
  takes effect immediately.
- EGN and ID numbers are encrypted with AES-256-GCM. A keyed hash (blind index)
  keeps them unique and searchable, and responses only ever show the last digits.
- An audit log records every admin action, written in the same transaction as
  the action itself.

**Quality**

- 224 API tests: unit tests, plus integration tests against an in-memory
  MongoDB replica set, including 12 race scenarios and the busy-day
  simulation. Line coverage is 93%.
- 85 web tests: Vitest, Testing Library, and MSW mocking at the network level.
- 55 end-to-end API requests (Bruno) run in CI against the Docker stack, through nginx.
- Strict TypeScript, ESLint and Prettier everywhere; CI runs all of it on every push.
- Accessible UI: labelled dialogs with focus trapping, errors linked to their
  inputs, keyboard support. English and Bulgarian, with currency and date
  formats per language, plus a dark theme.

## How money stays correct

MongoDB transactions are atomic, but they use **snapshot isolation**: two
transactions that only *read* the same document do not conflict. So "check
something, then write something else" can interleave badly (write skew). Every
race below is closed by making the competing operations **write the same
document**, so MongoDB aborts one and the driver retries it against the new
state, or by turning the check into a single conditional update.

| Race | What could go wrong | What prevents it | Test |
| --- | --- | --- | --- |
| Parallel transfers from one account | Overdraft | Conditional debit `{ balance: { $gte: amount } }` | 30 at once |
| Double click or retry of a transfer or deposit | Paid twice, or "insufficient balance" for a transfer that went through | `Idempotency-Key` looked up *inside* the transaction; unique index as backstop | 8 runs × 3 copies |
| Close an account while money arrives | Money in a closed account | Close is one conditional update (active, balance 0, nothing pending); credits only match open accounts; the two writes conflict | 12 runs |
| Close an account with a large transfer waiting | Approval or refund hits a closed account | `pendingTransfers` counter on both accounts, written by the transfer, required to be 0 to close | ✓ |
| Two admins review one transfer | Paid twice, or approved *and* refunded | Review is a conditional update on `status: pending` | 8 transfers × 3 reviews |
| Open accounts in parallel | Account limit exceeded | Opening writes the user document (`accountsRevision`) in the same transaction | 12 at once |
| Delete a user while they open an account | Orphaned account | Both transactions write the user document | 10 runs |
| Parallel wrong passwords | More guesses than the lockout allows | Each attempt reserves a slot atomically *before* bcrypt | 20 at once |
| Ledger check while money moves | False alarms from reads at different moments | All reads in one snapshot transaction | runs during 120 transfers |
| Password change | Stolen access tokens stay valid for 15 min | Tokens issued before the change are refused | ✓ |
| Endless write conflicts | Requests hang | 10 s retry budget, then `503` + `Retry-After`: nothing changed, safe to retry | ✓ |

Transactions also use `readConcern: snapshot` and `writeConcern: majority`, so
a committed transfer survives a primary failover.

**The simulation** (`server/tests/integration/simulation.test.ts`) runs a busy
day: 8 customers, 2 applicants and 3 admins act at once (transfers, double
clicks, retries, large transfers, emptying and closing accounts, deposits,
approvals racing rejections, freezes, blocks, deletions, ledger checks),
about 500 requests per seed. It then checks that every answer was allowed,
that **replaying the responses predicts every balance, pending counter and
stored transaction exactly** (a 4xx changed nothing, a 201 did what it said),
that every money movement has exactly one audit entry, and that the ledger
check passed every time it ran. Reintroducing a bug (say, forgetting the
`status: pending` condition on reviews) makes it fail with a readable report.

```bash
cd server
npx vitest run tests/integration/concurrency.test.ts                   # the race scenarios
SIM_SEEDS=40 SIM_STEPS=80 npx vitest run tests/integration/simulation.test.ts  # a longer stress run
SIM_SEED=7 npx vitest run tests/integration/simulation.test.ts         # replay one seed
```

## Architecture

```
 browser ── nginx ──┬── static React app (code-split per route)
                    └── /api ── Express API ── MongoDB (replica set)
```

The API is layered: **routes** (validation middleware) → **controllers**
(HTTP only) → **services** (business rules, transactions) → **repositories**
(Mongoose queries) → **models**. Errors carry a stable `errorCode`
(e.g. `transactions.insufficientBalance`) that the client translates.

```
server/            Express API (TypeScript, ESM)
  src/services/    business rules: transfers, approvals, auth sessions, ledger
  src/validation/  zod schemas: the API's contract
  src/scripts/     seed-admin, seed-demo, migrate, reconcile
  tests/           unit/ and integration/ (supertest + in-memory replica set)
client/            React app (Vite, TanStack Query, Zustand, react-hook-form, i18next)
bruno-api-tests/   end-to-end API collection (Bruno, YAML)
docker-compose.yml mongo (replica set) + api + web (nginx)
```

## Run it

### With Docker (whole stack)

```bash
cp .env.example .env         # fill in the secrets: generation commands inside
docker compose up -d --build
docker compose exec api node dist/scripts/seed-admin.js
# optional demo customers (public passwords, never on a real deployment):
docker compose exec -e NODE_ENV=development api node dist/scripts/seed-demo.js
```

Open http://localhost:8080. Log in as the admin from `.env`, or as `demo` / `Demo1234!`.

### For development

MongoDB must be a **replica set**, because transfers use transactions.
MongoDB Atlas is one already; locally, `docker compose up -d mongo` gives you one.

```bash
# API on :5900
cd server
cp .env.example .env         # fill in secrets
npm ci
npm run seed:admin
npm run seed:demo            # optional
npm run dev

# Web app on :5173 (second terminal)
cd client
cp .env.example .env
npm ci
npm run dev
```

## Tests

| What | Command | Notes |
| --- | --- | --- |
| API unit + integration | `cd server && npm test` | in-memory MongoDB replica set, nothing to set up |
| Web app | `cd client && npm test` | jsdom + MSW, real translations |
| Coverage | `npm run test:coverage` in either | CI fails if coverage drops |
| End-to-end API | `cd bruno-api-tests && npm test` | needs a running API and `SEED_ADMIN_USERNAME`/`SEED_ADMIN_PASSWORD` in the environment |
| Everything static | `npm run lint && npm run typecheck` (root) | |

## API

All endpoints are under `/api` and answer
`{ success, data?, meta?: { limit, offset, total }, errorCode?, details? }`.

| Area | Endpoints |
| --- | --- |
| Auth | `POST auth/register` · `POST auth/login` · `POST auth/refresh` · `POST auth/logout` · `GET auth/me` · `POST auth/change-password` |
| Accounts (own) | `GET accounts` · `GET accounts/:id` · `POST accounts` · `PATCH accounts/:id` (rename) · `DELETE accounts/:id` (close, must be empty) |
| Transfers (own) | `GET transactions?accountId=` · `GET transactions/:id` · `POST transactions` (optional `Idempotency-Key` header) |
| Users | `GET users/:id` (self or admin). Admin only: `GET users` (search) · `GET users/username/:username` · `POST users` · `PATCH users/:id` · `PATCH users/block/:username` · `PATCH users/unblock/:username` · `DELETE users/:id` |
| Admin | `GET admin/stats` · `GET admin/transactions/pending` · `POST admin/transactions/:id/approve` · `POST admin/transactions/:id/reject` · `GET admin/users/:id/accounts` · `PATCH admin/accounts/:id/status` · `POST admin/accounts/:id/deposit` · `GET admin/audit-log` · `GET admin/reconciliation` |
| Public | `GET health` · `GET ready` · `GET config` |

## Configuration

Every variable is validated at startup, and the API refuses to start with a
list of what is wrong. See [`server/.env.example`](server/.env.example) for
all of them and their defaults. Secrets:

| Variable | Requirement |
| --- | --- |
| `JWT_SECRET` | at least 32 characters |
| `PII_ENCRYPTION_KEY` | 64 hex characters (32 bytes) |
| `PII_HASH_KEY` | at least 32 characters |

### Upgrading a database from the previous version

Older data stored EGNs in plain text, used numeric account numbers and kept
no deposit history. `npm run migrate` reports what it would change without
writing anything; `npm run migrate -- --apply` encrypts personal data, gives
accounts IBANs, backfills transaction references, records opening balances so
the ledger reconciles, counts the transfers waiting for approval on each
account, installs the database validators, then runs the reconciliation.
Back up first, and stop the API while it runs.

Installing validators needs the `collMod` privilege (MongoDB's `dbAdmin` role;
on Atlas, a user with "Atlas admin" or `dbAdmin` on the database). Without it
the API starts anyway and logs a warning: the application-level checks still
apply.

## Design notes

- **Why keep a balance on the account and also a ledger?** Reading the
  balance must be cheap, and proving it must be possible. Both are updated in
  one transaction, and the reconciliation endpoint checks they agree.
- **Why a conditional `updateOne` and not "read balance, then write"?** Two
  requests can read the same balance before either writes. A single atomic
  `{ balance: { $gte: amount } }` update cannot overdraw.
- **Why opaque refresh tokens in the database?** They can be revoked (logout,
  password change, block) and rotated, and only their SHA-256 hash is stored.
- **Why a blind index for the EGN?** Encryption alone would break uniqueness
  checks and exact search. An HMAC of the value supports both without being
  reversible.
- **Why count pending transfers on the account?** "Does this account have a
  transfer waiting?" is a query on another collection: a read, and reads do
  not conflict. A counter on the account turns it into a field that the
  transfer and the close both write, so they cannot interleave.
- **Why look up the idempotency key inside the transaction?** Two copies of a
  request both miss a lookup done before it. Inside, the second copy's writes
  conflict with the first, it is retried after the first commits, and then it
  finds the first one's transaction and returns it.
- **Why `503 server.busy` and not just retry forever?** A client can act on
  "nothing happened, try again"; a hanging request it cannot. With an
  `Idempotency-Key`, even a timeout with an unknown outcome is safe to retry.
- **CSRF**: cookies are `SameSite=strict`, the API accepts only JSON, and CORS
  allows only the configured origin. If you ever deploy the client on another
  site with `SameSite=none`, add CSRF tokens.

## License

Educational/demo project. "Kestrel Bank" is fictional.
