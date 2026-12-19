# Kestrel Bank

[![CI](https://github.com/nikoladevelops/react-banking-dashboard/actions/workflows/ci.yml/badge.svg)](https://github.com/nikoladevelops/react-banking-dashboard/actions/workflows/ci.yml)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Node.js 24](https://img.shields.io/badge/Node.js-24-5FA04E?logo=nodedotjs&logoColor=white)
![Express 5](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![MongoDB 8](https://img.shields.io/badge/MongoDB-8_replica_set-47A248?logo=mongodb&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-one_command_setup-2496ED?logo=docker&logoColor=white)

A full-stack online banking app. Customers open accounts and send money; bank
staff book cash deposits, approve large transfers and audit the ledger. Built
with a **React 19 + TypeScript** single-page app, an **Express 5 REST API** on
**Node.js 24**, **MongoDB 8** (a replica set, for multi-document transactions),
**nginx** and **Docker**. It works in English and Bulgarian, on phones, tablets
and desktops, in light and dark mode.

The focus is on what a real bank cannot get wrong: **money is never created or
lost, even under concurrent requests**, a retried request never pays twice, and
personal data is encrypted at rest and kept out of logs.

![Customer dashboard](docs/screenshots/dashboard.png)

| New transfer | Admin dashboard | Bulgarian, dark theme |
| --- | --- | --- |
| ![Transfer form with the large-transfer notice](docs/screenshots/transfer.png) | ![Admin dashboard with a transfer waiting for approval and the ledger check](docs/screenshots/admin.png) | ![Customer dashboard in Bulgarian with the dark theme](docs/screenshots/dashboard-bg-dark.png) |

## Quick start

With [Docker](https://docs.docker.com/get-docker/) installed:

```bash
git clone https://github.com/nikoladevelops/react-banking-dashboard.git
cd react-banking-dashboard
./setup.sh
```

Open **http://localhost:8080** and sign in as `demo` / `Demo1234!` (a
customer), or as `admin` with the `SEED_ADMIN_PASSWORD` that `setup.sh` wrote
to `.env`. The script creates `.env` with fresh random secrets (it never
changes an existing one), builds and starts MongoDB, the API and the web app,
then creates the admin and two demo customers. `./setup.sh --no-demo` skips
the demo customers. On Windows, run it from WSL or Git Bash, or follow the
[step by step](#option-b-docker-step-by-step) instructions.

**Contents:** [Quick start](#quick-start) · [Features](#features) ·
[Tech stack](#tech-stack) ·
[Run it locally](#run-it-locally) ·
[How money stays correct](#how-money-stays-correct) ·
[Security](#security) · [Architecture](#architecture) · [Tests](#tests) ·
[API](#api) · [Configuration](#configuration) ·
[Going to production](#going-to-production) ·
[Known limitations](#known-limitations) · [Design notes](#design-notes)

## Features

### For customers

- **Sign up** with your personal details: EGN, name in Cyrillic and Latin,
  phone and address. Passwords need at least 8 characters, one of them special.
- **Accounts:** open up to 10 (current, savings, checking, business or free
  current) in EUR, USD or GBP. Each gets a valid Bulgarian IBAN that you can
  copy with one click. Rename an account at any time; close it once it is
  empty (if it cannot be closed yet, the Close button explains why).
- **Transfers:** send money to any IBAN, or between your own accounts. The form
  shows what is available and checks your input as you type. Amounts are typed
  the way your language writes them, and the form says back what it understood
  ("You will send €1,250.50"); input that could mean two things, such as
  "1,250" in Bulgarian (where the comma is the decimal mark), is refused
  instead of guessed. Transfers of
  €10,000 or more are checked by the bank first: the money is held, the
  transfer shows as pending, and it either reaches the recipient once approved
  or comes back to you with the reason it was rejected.
- **History:** every transaction, for one account or all of them, with its
  status.
- **Security settings:** change your password, which signs out every other
  device. Five wrong passwords lock the account for 15 minutes.

### For bank staff (admins)

- **Dashboard:** users, blocked users, active and frozen accounts, transfers
  waiting for approval, and the money held in each currency.
- **Approve or reject large transfers.** A rejection carries a reason that the
  customer sees. Staff cannot review a transfer from or to their own accounts.
- **Book cash deposits:** the only way money enters the bank, always recorded,
  never into your own account.
- **Customers:** search by username, email or exact EGN. On a customer's page,
  freeze or unfreeze their accounts and block or unblock them (a block ends
  their sessions immediately and for good: after an unblock they sign in
  again).
- **Ledger check:** recomputes every balance from the transaction history and
  shows where every cent is: cash deposited = money in accounts + money held
  for approval.
- **Audit log:** every staff action, who did it and when.

### Everywhere

- English and Bulgarian, with dates and amounts in each language's format.
- Light and dark theme: follows your system until you pick one.
- Works on phones, tablets and desktops. Dialogs trap focus, form errors are
  linked to their fields, and everything works with the keyboard. Checked
  with axe in both themes: no violations.
- **Nothing is sent twice by accident.** A dialog stays open, and cannot be
  dismissed, while it is sending. It keeps one `Idempotency-Key`, so pressing
  Send again after an error or a timeout can never pay twice.
- If the bank cannot be reached when the app starts, it says so and offers to
  retry, instead of showing a sign-in page that would not work either.

## Tech stack

| Layer | Technologies |
| --- | --- |
| **API** | Node.js 24, Express 5, TypeScript (strict, ES modules), Mongoose 9 with multi-document transactions, zod 4 validation of every input, JWT access tokens and rotating refresh tokens in HttpOnly cookies, bcrypt, helmet, express-rate-limit, pino logs |
| **Database** | MongoDB 8 as a replica set (transactions need one), JSON-schema validators that refuse negative balances, AES-256-GCM encryption and a keyed hash for personal data |
| **Web** | React 19, TypeScript (strict), Vite 8, React Router 7, TanStack Query 5, Zustand 5, react-hook-form, axios, i18next (English and Bulgarian), Tailwind CSS 4, a self-hosted Noto Serif font |
| **Tests** | Vitest, Supertest and mongodb-memory-server (an in-memory replica set) for the API; Testing Library and MSW for the web app; Bruno for end-to-end API tests; a customer simulation in plain Node.js |
| **Run and deploy** | Docker Compose (MongoDB, API, nginx), nginx serving the app with a strict Content Security Policy, GitHub Actions CI |

## Run it locally

You need **[Docker](https://docs.docker.com/get-docker/)** with Docker Compose.
For development mode you also need **[Node.js](https://nodejs.org/) 22 or
newer** (CI uses 24).

### Option A: one command

`./setup.sh`, as in the [quick start](#quick-start). The steps below are what it
does, if you prefer to run them yourself.

### Option B: Docker, step by step

MongoDB, the API and the web app (nginx) in containers, as in production.

1. **Get the code.**

   ```bash
   git clone https://github.com/nikoladevelops/react-banking-dashboard.git
   cd react-banking-dashboard
   ```

2. **Create `.env`** from the example:

   ```bash
   cp .env.example .env
   ```

   Then fill in the three secrets and the admin password. Generate each secret
   separately, so all three are different:

   ```bash
   openssl rand -hex 32
   # or, with Node: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

   A finished `.env` looks like this (with your own values):

   ```dotenv
   # Three different values, each from `openssl rand -hex 32`
   JWT_SECRET=0f6c1d...
   PII_HASH_KEY=9a4be2...
   PII_ENCRYPTION_KEY=5d17f0...
   SEED_ADMIN_USERNAME=admin
   SEED_ADMIN_EMAIL=admin@kestrel.example
   SEED_ADMIN_PASSWORD=Pick-a-strong-one!
   ```

3. **Start everything.** The first build takes a few minutes.

   ```bash
   docker compose up -d --build --wait
   ```

   `docker compose ps` should now show `mongo`, `api` and `web` as healthy.
   If a secret is missing or too short, the API does not start and
   `docker compose logs api` names it.

4. **Create the admin** from the `SEED_ADMIN_*` values:

   ```bash
   docker compose exec api node dist/scripts/seed-admin.js
   ```

5. **Optional: add demo customers** (`demo` and `maria`, password `Demo1234!`)
   with accounts and some history. Their passwords are public, so the script
   only runs when you say it is not production:

   ```bash
   docker compose exec -e NODE_ENV=development api node dist/scripts/seed-demo.js
   ```

6. **Open http://localhost:8080** and sign in as the admin or as `demo`.
   (To use another address, such as your computer's IP from a phone, add it to
   `FRONTEND_URL` in `.env` and run step 3 again.)

To stop: `docker compose down` keeps the data; `docker compose down -v` deletes
it too.

### Option C: development mode (hot reload)

The API and the web app run on your machine; only MongoDB runs in Docker.

1. **Start MongoDB.** Transfers use transactions, which need a replica set; this
   one is a single-node replica set on `127.0.0.1:27017`. (MongoDB Atlas works
   too: it is always a replica set.)

   ```bash
   docker compose up -d mongo
   ```

2. **Configure the API:**

   ```bash
   cd server
   cp .env.example .env
   ```

   Generate the three secrets as in Option B and set `SEED_ADMIN_PASSWORD`.
   Everything else already matches this setup:

   ```dotenv
   NODE_ENV=development
   PORT=5900
   MONGO_URI=mongodb://localhost:27017/kestrel_bank?replicaSet=rs0&directConnection=true
   FRONTEND_URL=http://localhost:5173
   # Three different values, each from `openssl rand -hex 32`
   JWT_SECRET=0f6c1d...
   PII_HASH_KEY=9a4be2...
   PII_ENCRYPTION_KEY=5d17f0...
   SEED_ADMIN_USERNAME=admin
   SEED_ADMIN_EMAIL=admin@kestrel.example
   SEED_ADMIN_PASSWORD=Pick-a-strong-one!
   ```

3. **Install, seed and start the API** (http://localhost:5900):

   ```bash
   npm ci
   npm run seed:admin
   npm run seed:demo      # optional demo customers
   npm run dev
   ```

4. **Start the web app** in a second terminal (http://localhost:5173):

   ```bash
   cd client
   cp .env.example .env   # VITE_API_BASE_URL=http://localhost:5900/api
   npm ci
   npm run dev
   ```

### Updating to a newer version

Your data stays where it is (the Docker volume, or your own MongoDB).

- **Docker (Options A and B):** get the new code and rebuild. Only what
  changed is rebuilt, and the containers restart with it.

  ```bash
  git pull
  docker compose up -d --build --wait
  ```

  Running `./setup.sh` again does the same: it keeps your `.env` and your
  data, and skips the admin and demo customers that already exist.
- **Development mode (Option C):** `git pull`, then `npm ci` in both `server`
  and `client` (the dependencies may have changed), and restart `npm run dev`
  in each.
- **New settings:** compare your `.env` files with the `.env.example` next to
  them. If a required setting is missing, the API does not start and names it.
- **Coming from the first version of the app** (before Kestrel Bank)? Upgrade
  the database once, as described in
  [Upgrading a database from the previous version](#upgrading-a-database-from-the-previous-version).

### Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| The API exits at startup with a list of problems | Every setting is validated first. Fix the variables it names (a missing or short secret, a `FRONTEND_URL` with a path...). |
| `Transaction numbers are only allowed on a replica set member or mongos` | `MONGO_URI` points at a standalone MongoDB. Use the compose `mongo` service or Atlas. |
| Signing in fails with "This request came from a page that is not part of Kestrel Bank" | The address in your browser is not in `FRONTEND_URL`. It must match exactly: scheme, host and port, no trailing slash (`localhost` and `127.0.0.1` count as different). |
| Signed out right after signing in, over plain HTTP | Secure cookies only travel over HTTPS. Locally, leave `COOKIE_SECURE` unset (or `false`). |
| `port is already allocated` or `EADDRINUSE` | Something else uses 27017, 5900, 5173 or 8080. Stop it, or change the port in `docker-compose.yml` or `server/.env`. |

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
| Password change | A stolen session survives it: its access token for up to 15 min, or a refresh that runs at the same moment for good | The change increments the user's session version, which every access and refresh token carries; older ones are refused | ✓ |
| Block, then unblock | The session the block was meant to end works again | The block increments the session version the same way | ✓ |
| Endless write conflicts | Requests hang | 10 s retry budget, then `503` + `Retry-After`: nothing changed, safe to retry | ✓ |

Transactions also use `readConcern: snapshot` and `writeConcern: majority`, so
a committed transfer survives a primary failover. Balances are integers in
cents, parsed from strings, never floats.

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

### Simulate customers against the running app

`tools/simulate-customers.mjs` does the same through the real stack (nginx,
API, MongoDB replica set), over HTTP like the web app: 40 customers sign up at
once, open accounts (one asks for 14 at once and must get exactly 10), get
cash deposits (half of them double clicked by two admins at once), then send
transfers three at a time: small, large (held for review), far beyond their
balance, and the same request three times with one key. Meanwhile two admins
answer each waiting transfer at the same moment, one approving and one
rejecting, freeze and unfreeze accounts, and run the ledger check. Finally 30
transfers of 5.00 leave an account holding 100.00 at once: exactly 20 may
succeed. It then compares **every balance with what the answers said happened
to it**, checks that the customers hold exactly what was deposited, and runs
the ledger check. CI runs it after the Bruno collection.

All of it comes from one address, so raise the rate limits first (add these
to `.env`, then `docker compose up -d`; remove them afterwards):

```dotenv
RATE_LIMIT_AUTH_MAX=5000
RATE_LIMIT_API_MAX=500000
```

```bash
SEED_ADMIN_PASSWORD='the value from .env' node tools/simulate-customers.mjs
CUSTOMERS=150 ROUNDS=45 SEED=7 SEED_ADMIN_PASSWORD='...' node tools/simulate-customers.mjs  # heavier
```

A typical run: about 1,500 requests in 6 seconds, every balance as expected,
and every cent accounted for. Heavier runs (150 customers, about 9,500
requests) pass the same checks. Under heavy contention a few transfers may
answer `503 server.busy`: nothing changed, and the tool sends them again with
the same key, as a customer pressing Send again in the same dialog would.

### The database guards itself too

JSON-schema validators refuse a negative or fractional balance even from code
that skips every check, and `GET /api/admin/reconciliation` (or
`npm run reconcile`) proves from one consistent snapshot that nothing was
created or lost.

## Security

What an attacker would try, and what stops it:

| Attack | Protection |
| --- | --- |
| **SQL / NoSQL injection** | There is no SQL. For MongoDB, every body, query and route parameter goes through a strict zod schema, so a field that should be a string can never arrive as an operator object like `{"$ne": null}`. Mongoose's `strictQuery: "throw"` refuses unknown filter fields, Express 5's simple query parser never builds nested objects, and user search escapes regular-expression characters. |
| **Cross-site scripting (XSS)** | React escapes everything it renders and the app never injects raw HTML. The Content Security Policy allows scripts, styles and fonts only from the app's own origin: no inline code, no CDNs. An injected `<script>` or `onerror=` would not run. |
| **Cross-site request forgery (CSRF)** | Session cookies are `SameSite=strict`, the API reads only JSON bodies, and every POST, PUT, PATCH or DELETE whose `Origin` is not the frontend's is refused before any route runs. |
| **Clickjacking** | `frame-ancestors 'none'` and `X-Frame-Options: DENY`: no other site can frame the app. |
| **Session theft** | Tokens live in `httpOnly` cookies that scripts cannot read. Access tokens expire after 15 minutes. Refresh tokens rotate on every use, only their SHA-256 hash is stored, and replaying an old one revokes the whole session. Logout, a password change or a block end sessions at once; sessions a block ended stay ended after an unblock. |
| **Password guessing** | bcrypt with cost 12, a lockout after 5 failures (counted atomically, so parallel guesses cannot exceed it), per-IP rate limits, and the same response time for unknown usernames. |
| **Broken access control** | The user is reloaded on every request, so a block or role change applies immediately. Admin routes check the role. Customers see only their own accounts and get a 404 for anyone else's, so IDs cannot be probed. Unknown fields are rejected: nobody can send `{"role": "admin"}` or `{"balance": 999999}`. |
| **Insider fraud** | Large transfers need a second person. Staff cannot approve, reject or deposit into their own accounts. Every staff action is in the audit log, written in the same transaction as the action itself. |
| **Data leaks** | EGNs and ID numbers are encrypted with AES-256-GCM and only ever shown masked; a keyed hash (blind index) keeps them unique and searchable. Logs drop cookies, passwords, EGNs and personal search terms. API responses are `Cache-Control: no-store`. Errors never include stack traces. Fonts are self-hosted, so no third party sees the app's visitors. |
| **Denial of service** | A 10 kB JSON limit (nginx refuses bodies over 64 kB), rate limits, at most 100 items per page, and a 10-second budget for retried transactions. |

## Architecture

```mermaid
flowchart LR
  browser([Browser]) --> nginx[nginx]
  nginx -->|static files| app[React app, code-split per route]
  nginx -->|/api| api[Express API]
  api --> db[(MongoDB replica set)]
```

The API is layered, and each layer has one job: **routes** (validation
middleware) → **controllers** (HTTP only) → **services** (business rules and
transactions) → **repositories** (Mongoose queries) → **models**. Errors carry
a stable `errorCode` (for example `transactions.insufficientBalance`) that the
client translates.

```
server/            Express API (TypeScript, ESM)
  src/services/    business rules: transfers, approvals, auth sessions, ledger
  src/validation/  zod schemas: the API's contract
  src/scripts/     seed-admin, seed-demo, migrate, reconcile
  tests/           unit/ and integration/ (supertest + in-memory replica set)
client/            React app (Vite, TanStack Query, Zustand, react-hook-form, i18next)
bruno-api-tests/   end-to-end API collection (Bruno, YAML)
tools/             simulate-customers.mjs: many customers and admins at once, against the running app
docker-compose.yml mongo (replica set) + api + web (nginx)
setup.sh           one command from a fresh clone to a running bank
```

## Tests

| What | Command | Notes |
| --- | --- | --- |
| API unit + integration | `cd server && npm test` | 237 tests against an in-memory MongoDB replica set, nothing to set up, including the busy-day simulation. Line coverage 93%. |
| Web app | `cd client && npm test` | 124 tests: Vitest, Testing Library, MSW at the network level, real translations (and a check that every API error code is translated in both languages). Line coverage 82%. |
| Coverage | `npm run test:coverage` in either | CI fails if coverage drops |
| End-to-end API | `cd bruno-api-tests && npm test` | 55 requests. Needs a running API and `SEED_ADMIN_USERNAME`/`SEED_ADMIN_PASSWORD` in the environment |
| Customers at once | `node tools/simulate-customers.mjs` | Against the running app; see [Simulate customers](#simulate-customers-against-the-running-app) |
| Everything static | `npm run lint && npm run typecheck` (root) | Strict TypeScript, ESLint, Prettier |

CI runs all of it on every push to `main` and every pull request, and runs the
Bruno collection and then the customer simulation against the Docker stack,
through nginx.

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
list of what is wrong. [`server/.env.example`](server/.env.example) lists all
of them with their defaults. The ones with rules:

| Variable | Requirement |
| --- | --- |
| `JWT_SECRET` | at least 32 characters |
| `PII_ENCRYPTION_KEY` | 64 hex characters (32 bytes) |
| `PII_HASH_KEY` | at least 32 characters |
| `FRONTEND_URL` | one or more origins, comma separated, exactly as the browser shows them (`https://bank.example`) |
| `BCRYPT_ROUNDS` | 4 to 15; at least 10 in production |
| `COOKIE_SAMESITE` | `none` requires secure cookies |
| `RATE_LIMIT_AUTH_MAX`, `RATE_LIMIT_API_MAX` | per client address: failed sign-ins and sign-ups per 15 minutes (default 20), API requests per minute (default 300) |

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

## Going to production

1. **HTTPS everywhere.** Terminate TLS in front of nginx and send HSTS from
   there. Leave `COOKIE_SECURE` unset: production defaults to secure cookies.
   Set `TRUST_PROXY` to the number of proxies in front of the API, so rate
   limits see real client addresses.
2. **Fresh secrets**, kept in a secret manager, never the examples. Changing
   `JWT_SECRET` signs everyone out. `PII_ENCRYPTION_KEY` and `PII_HASH_KEY`
   must never be lost or changed, or the encrypted data cannot be read again:
   back them up, separately from the database.
3. **A real MongoDB:** a replica set with authentication and TLS (Atlas, or
   your own), with point-in-time backups. The compose file's MongoDB has no
   password and listens only on `127.0.0.1`: fine for a laptop, not for a
   server.
4. **Exact origins** in `FRONTEND_URL`: the address your users type.
5. **No demo data.** Its passwords are public; the seed refuses
   `NODE_ENV=production`.
6. **Watch it.** Logs are JSON (pino) and share a request id with nginx.
   `/api/health` is the liveness probe and `/api/ready` the readiness probe.
   Schedule `npm run reconcile`: it exits with 1 if anything does not add up.

## Known limitations

What a real bank would still add or change:

- **No second factor, email or SMS:** no 2FA, email verification or password
  reset. A real bank needs all three.
- **Sessions slide:** every refresh extends a session by 7 days, so an active
  user stays signed in. EU online banking (PSD2) signs you out after 5 idle
  minutes; `REFRESH_TOKEN_TTL_DAYS` and `ACCESS_TOKEN_TTL_SECONDS` tune this.
- **Registration says whether a username, email or EGN is already taken.**
  The form needs it to be helpful, and rate limits slow down anyone harvesting
  it; a bank would verify identity before opening anything anyway.
- **Idempotency keys never expire.** Each is stored with its transaction, so
  the cost is one index entry per transfer; a larger system would drop them
  after a day.
- **The ledger check reads everything in one snapshot,** and MongoDB ends
  snapshot transactions after 60 seconds: fine for thousands of accounts, not
  for millions, which need incremental checkpoints.
- **Rate limits live in each API process's memory.** One instance is fine;
  several behind a load balancer need a shared store (Redis) so the limits
  hold across them.
- **User management screens:** creating, editing and deleting users works
  through the API (with tests) but has no screens yet.
- **Bruno's own dependencies** have npm advisories. It is a test runner that
  is never deployed; the server and client have none.

## Design notes

- **Why keep a balance on the account and also a ledger?** Reading the
  balance must be cheap, and proving it must be possible. Both are updated in
  one transaction, and the reconciliation endpoint checks they agree.
- **Why a conditional `updateOne` and not "read balance, then write"?** Two
  requests can read the same balance before either writes. A single atomic
  `{ balance: { $gte: amount } }` update cannot overdraw.
- **Why opaque refresh tokens in the database?** They can be revoked (logout,
  password change, block) and rotated, and only their SHA-256 hash is stored.
- **Why a session version on the user, on top of revoking refresh tokens?**
  Revoking covers the tokens that exist when a block or password change
  commits, but a refresh running at that same moment can store a new one a
  millisecond later, and access tokens are not stored at all. A counter on
  the user, stamped into both kinds of token, covers every timing: anything
  issued under an older version is refused.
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
- **Why check `Origin` when cookies are already `SameSite=strict`?** SameSite
  is about *sites*, not origins: a page on a sibling subdomain is the same
  site and would send the cookies. The approve endpoint takes no body, so the
  JSON-only parser would not stop a hidden form either. The Origin check
  closes both, and keeps CSRF closed if a deployment ever needs
  `SameSite=None`.
- **Why a theme script file instead of inline code?** The theme must apply
  before the first paint (no white flash in dark mode), which needs a script
  in `<head>`. As a file it is allowed by `script-src 'self'`, so the CSP can
  forbid every inline script.

## License

Educational/demo project. "Kestrel Bank" is fictional.
