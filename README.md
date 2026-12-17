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
  transaction record. A test fires 30 parallel transfers at one account and
  checks that it can never go negative.
- Every balance can be recomputed from history:
  `GET /api/admin/reconciliation` proves nothing was created or lost.
- `Idempotency-Key` header: a double click or a retry after a timeout returns
  the original transfer instead of sending the money again.
- Four-eyes rule: transfers of 10,000 or more wait for an admin's approval.
  The money is held from the sender meanwhile, and an admin cannot approve
  their own transfer.
- Money only enters through an admin's recorded cash deposit. Accounts are
  closed, never deleted, so history stays readable.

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

- 195 API tests: unit tests, plus integration tests against an in-memory
  MongoDB replica set. Coverage is 93%.
- 80 web tests: Vitest, Testing Library, and MSW mocking at the network level.
- 54 end-to-end API requests (Bruno) run in CI against the Docker stack, through nginx.
- Strict TypeScript, ESLint and Prettier everywhere; CI runs all of it on every push.
- Accessible UI: labelled dialogs with focus trapping, errors linked to their
  inputs, keyboard support. English and Bulgarian, with currency and date
  formats per language, plus a dark theme.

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
the ledger reconciles, then runs the reconciliation. Back up first.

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
- **CSRF**: cookies are `SameSite=strict`, the API accepts only JSON, and CORS
  allows only the configured origin. If you ever deploy the client on another
  site with `SameSite=none`, add CSRF tokens.

## License

Educational/demo project. "Kestrel Bank" is fictional.
