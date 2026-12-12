# Eventline · Event Ticket Booking System

An Incubyte TDD kata for discovering upcoming events and reserving tickets. Visitors register and log in. Members can filter events, book multiple seats and cancel eligible bookings. Administrators manage event details and inventory.

[Verification matrix](reports/requirements.md) · [Test report](reports/test-report.md) · [Architecture](docs/architecture.md) · [AI inventory](prompts/README.md)

![Upcoming events with category illustrations, dates, prices and availability](docs/screenshots/desktop-discover.png)

<details>
<summary>Booking, history and administration on mobile</summary>

<img src="docs/screenshots/mobile-book.png" width="30%" alt="Choose tickets and review the exact total">
<img src="docs/screenshots/mobile-history.png" width="30%" alt="Booking history and cancellation">
<img src="docs/screenshots/mobile-admin.png" width="30%" alt="Administrator controls">

[All 16 desktop and mobile captures](docs/screenshots) use fictional Playwright fixtures.
</details>

## How it works

```mermaid
flowchart LR
  UI["React SPA"] -->|"/api"| API["Express + Zod"]
  API --> Auth["Accounts and JWT"]
  API --> Events["Event management"]
  API --> Orders["Booking and cancellation"]
  Events --> Lock["Event row lock"]
  Orders --> Lock
  Lock --> DB[(PostgreSQL)]
  Auth --> DB
  Events --> DB
```

- React Router separates screens. TanStack Query shares server data and isolates searches. TypeScript, Vite and Tailwind provide typed components, local proxying and responsive styling.
- Node.js and Express host one modular API. Prisma handles schema migrations and normal queries. PostgreSQL constraints and row locks keep reservations consistent under contention.
- [User → Booking ← Event](backend/prisma/schema.prisma) links each reservation to one owner and one event. A booking stores the quantity, purchase prices, UTC timestamp and status. Users and events can each have many bookings.
- Booking and cancellation require a start strictly in the future after acquiring the event lock. Cancellation is owner-only and restores the full quantity once. Confirmed bookings prevent deletion and rescheduling. Cancelled-only events are archived with their code reserved. Events without history may be deleted.
- INR prices use integer paise. Totals use BigInt and cross JSON as decimal strings. The browser uses India time and explicitly converts admin input from +05:30. See [transaction order and trade-offs](docs/architecture.md).

## Getting started

Verified on Windows with PowerShell, Node.js 22.21.1, npm 10.9.4 and native PostgreSQL 19.0. Prisma's documented PostgreSQL matrix lists through 18. Version 19 passed the exercised operations locally. See [compatibility notes](docs/architecture.md#isolation-and-dependency-constraints). Use a fresh PostgreSQL instance on loopback port 5432 and make its bin directory available on PATH. No Docker or hosted service is needed.

### 1. Install from the repository root

```powershell
cd backend
npm ci
npx prisma generate
cd ../frontend
npm ci
cd ../backend
```

### 2. Configure local databases

[Environment key reference](backend/.env.example) contains no values. Do **not** copy it into .env. The one-time setup creates that file. If already provisioned, keep the existing file, check its keys and run only the migrations as needed. Never commit it or put secrets in Vite variables.

We chose native PostgreSQL for fast, repeatable local tests without depending on
a hosted service. Use a fresh local instance on port 5432. From `backend`, run
the following once in PowerShell with PostgreSQL command line tools on PATH.
Enter the administrator password only at the hidden psql prompts.

```powershell
if (Test-Path .env) { throw "Local settings already exist" }
psql -X -W -v ON_ERROR_STOP=1 -v VERBOSITY=sqlstate -h 127.0.0.1 -p 5432 -U postgres -d postgres -f .\prisma\setup-local.sql
```

The script creates `event_booking_dev` and `event_booking_test` and writes generated
role credentials to the ignored `.env`. Keep this file private. The roles can create
objects in their own public schemas for migrations. Neither needs cluster privileges.
Use a fresh shell without overriding connection variables to deploy the same migration
to each database.

```powershell
$env:NODE_ENV = "development"
npx prisma migrate deploy
$env:NODE_ENV = "test"
npx prisma migrate deploy
Remove-Item Env:NODE_ENV
```

Test connections require `TEST_DATABASE_URL`. The test helper checks the connected
role and database before deleting only the fixture accounts with their generated emails
and events with the fixture's unique code prefix. Event collection fixtures take a
test-only advisory lock so parallel suites do not see each other's events.

The app requires a private `JWT_SECRET` containing 32 cryptographically random bytes
encoded as 64 hex characters. From `backend`, append one to the ignored local file
after provisioning. Tests use temporary keys. Never share the file or reuse the key
across environments.

```powershell
node -e "const fs=require('node:fs'); if (!Object.hasOwn(require('node:util').parseEnv(fs.readFileSync('.env','utf8')), 'JWT_SECRET')) fs.appendFileSync('.env','\nJWT_SECRET='+require('node:crypto').randomBytes(32).toString('hex')+'\n')"
```

If psql is unavailable on PATH, use the full executable path with the PowerShell call operator. Stop on any error. The script is for an empty instance and does not reset existing roles or data. Do not rerun it after a partial failure without inspecting the databases and roles.

### 3. Optional local data and administrator

Run `npm run demo` from backend to add nine fictional events to the verified
local development database. Dates start three days ahead. A seven-day period
number in each code permits a fresh lineup each week. Existing codes are
skipped, so running it again in the same period preserves inventory and edits.
It never runs at startup. Use the command below and log in with the new account. The dashboard manages the same upcoming
collection as discovery. It does not offer past-event management.

From `backend` in a fresh local PowerShell session, confirm that `DATABASE_URL`
targets development. Use an unused email and a strong, unique password. The
command creates a new administrator and never promotes or overwrites an account.
Keep credentials out of files, command history and chat.

```powershell
try {
  $env:ADMIN_EMAIL = Read-Host "Admin email"
  $env:ADMIN_PASSWORD = [Net.NetworkCredential]::new("", (Read-Host "Admin password" -AsSecureString)).Password
  npm run admin:create
} finally {
  Remove-Item Env:ADMIN_EMAIL,Env:ADMIN_PASSWORD -ErrorAction SilentlyContinue
}
```

### 4. Start both applications

Use two terminals from the repository root.

```powershell
# Terminal 1
cd backend
npm start
```
```powershell
# Terminal 2
cd frontend
npm run dev
```

Open the local URL Vite prints (normally http://localhost:5173). Register and
then log in. Vite forwards /api to 127.0.0.1:3000. Use the default API port or
update the proxy in frontend/vite.config.ts. The production build expects the
same origin, with /api routed to Express and browser routes falling back to
index.html. No frontend secret or host-specific build setting is needed. Stop each server with Ctrl+C.

## Tests

Run these sequentially with both databases migrated. Playwright needs Chromium and starts its own isolated server.

```powershell
# From the root
cd backend
npm test
npm run coverage
npm run typecheck
npm run build
cd ../frontend
npm test
npm run coverage
npm run typecheck
npm run build
npx playwright install chromium
npm run e2e
```

On 13 December 2026, 118 backend tests, 21 UI tests and two Chromium workflows passed. Both builds and type checks passed. See [measured coverage, concurrency tests, rollback evidence and clean setup](reports/test-report.md).

## API contract

Use JSON under `/api`. Send `Authorization: Bearer <token>` except on register
and login. All protected routes can return 401. Admin routes can also return
403. Errors have shape `{ error: string }`. Malformed JSON or invalid input
can return 400. JSON size and encoding errors return 413 and 415 respectively. Unexpected server failures return 500.

| Method and path relative to /api | Request | Success | Other expected errors |
| --- | --- | --- | --- |
| POST /auth/register | email, password | 201 { id, email, role } | 400, 409 duplicate |
| POST /auth/login | email, password | 200 { token } | 400, 401 invalid credentials |
| POST /events (admin) | Event without id | 201 Event | 400, 409 code |
| GET /events | none | 200 Event[] | — |
| GET /events/search | query fields below | 200 Event[] | 400 filters |
| PUT /events/:id (admin) | Event without id or availableSeats | 200 Event | 400, 404, 409 code or reschedule |
| DELETE /events/:id (admin) | none | 204 empty | 400, 404, 409 confirmed bookings |
| POST /events/:id/add-seats (admin) | { seats } | 200 Event | 400, 404, 409 capacity |
| POST /events/:id/book | { tickets } | 201 Booking | 400, 404, 409 started or insufficient seats |
| GET /bookings/me | no query parameters | 200 HistoryItem[] | 400 query supplied |
| POST /bookings/:id/cancel | none | 200 Booking | 400, 404 missing or inaccessible, 409 started or cancelled |

IDs are positive integers. Event fields are shown in the creation example below.
Booking contains `id`, `userId`, `eventId`, `tickets`, `unitPricePaise` (number),
`totalPaise` (string), `bookedAt` (UTC ISO timestamp) and `status` (CONFIRMED or
CANCELLED). HistoryItem adds `event: { code, name, venue, category, startsAt }`.
History includes both statuses, newest timestamp first, then highest ID.
The server derives ownership from the token, including for administrators.

Use a JSON integer from 1 to 2,147,483,647 for tickets. Booking and cancellation
close at the start instant. Each successful POST to book creates a separate
reservation. Check history before retrying an uncertain submission. Cancellation
applies to the complete booking and restores its original quantity exactly once.

The additional supporting GET /api/auth/me returns only `{ id, email, role }` for the verified account or 401. It restores the current role without altering the eleven mandatory routes.

Both public routes accept JSON with only `email` and `password`. Email addresses
are trimmed and lowercased. Passwords must be at least eight characters long.
Invalid payloads return 400.

- `POST /api/auth/register` returns 201 with `id`, `email` and `role`. PostgreSQL
  enforces unique emails even for simultaneous requests. Conflicts return 409.
- `POST /api/auth/login` verifies the Argon2id hash and returns a `token` on success.
  Unknown accounts and incorrect passwords receive the same 401 response.

Send the token in `Authorization: Bearer <token>`. The API checks the HS256 signature,
expiration and user ID. Tokens last one hour and omit roles. Mount protected routes
after the authentication middleware in `createApp` to use `res.locals.userId`.
Event writes look up the current role in PostgreSQL on every request. A missing or
invalid token returns 401. A signed-in user without admin privileges receives 403
on administrative writes.

PUT replaces all six event fields except inventory. Supplying availableSeats on PUT returns 400. Use the dedicated add-seats endpoint with a positive integer.

Example creation body

```json
{
  "code": "JAZZ-42",
  "name": "Evening Jazz",
  "venue": "Blue Hall",
  "category": "Music",
  "startsAt": "2030-12-20T19:30:00+05:30",
  "ticketPricePaise": 19999,
  "availableSeats": 120
}
```

- The currency is INR. All API and storage amounts are integer **paise**.
  For example, 19999 means ₹199.99. Prices and available seats each range from
  0 to 2,147,483,647. Seat additions lock the event, sum confirmed tickets and
  check available plus confirmed plus the requested increment against that limit.
  This leaves room to restore every reservation without storing a second counter.
- Text is trimmed and required. Codes are uppercased before insertion or update.
  Invalid input returns 400, missing events 404 and duplicate codes or additions
  exceeding the inventory limit 409.
- Submit future ISO 8601 timestamps with `Z` or an explicit offset. PostgreSQL stores
  instants at millisecond precision. Responses use UTC. Only events starting strictly
  after the query time appear, including sold-out events.
- Search combines all supplied filters with AND. Use `name` or `venue` for
  case-insensitive literal substrings and `category` for case-insensitive exact
  matching. `minPricePaise` and `maxPricePaise` include both bounds.
  `startDate` and `endDate` are inclusive YYYY-MM-DD calendar dates in India
  (Asia/Kolkata, UTC+05:30). The interval starts at local midnight and excludes
  midnight following the end date. Either bound can stand alone. Inverted ranges
  return 400. Without filters, search matches the listing.

## Development history

The repository starts at `6aa25e5` with six foundation files. Representative test-first pairs are listed in chronological order. Inspect them with `git show <hash>`.

| Behaviour | Red | Green |
|---|---|---|
| Duplicate normalized email returns 409 | 7ff141d | 583116b |
| Contested purchases serialize before checking stock | 9c82439 | a006c97 |
| Capacity still permits restoration after a sale | 5581ad4 | 56f336f |
| Owner-only cancellation restores seats once | 1d1db78 | 7e62a46 |
| Confirmed bookings prevent rescheduling | a2304e6 | 9d005b2 |
| Preserve history during deletion | eec4f00 | 41a8e6f |
| Escape returns keyboard focus to Book | c00df95 | 3a33064 |

The test database client was shared in `326b85d`, and authentication moved out of application construction in `b1bf142`. Already-passing examples include direct user navigation in `533e662` and browser rescheduling conflict coverage in `a670559`.

## My AI Usage

Throughout this assessment, I used ChatGPT and OpenAI Codex collaboratively rather than treating AI as a one-step code generation tool.

ChatGPT helped me break down the requirements, evaluate architectural alternatives, define acceptance criteria and review the implementation reports. Codex was primarily responsible for implementation, test execution, debugging and maintaining the repository.

Initially, I followed a highly controlled workflow where each Red and Green phase was reviewed separately. As the project progressed, I recognized that this introduced considerable overhead. I transitioned to feature-based development batches while retaining genuine test-first development, separate commits and regression verification.

One of the most valuable aspects of this process was understanding that a working implementation is not necessarily a correct implementation under all conditions. Booking concurrency, transaction rollback, cancellation and inventory overflow required more careful reasoning than ordinary CRUD operations.

The dependency advisory and PostgreSQL compatibility questions also demonstrated the importance of distinguishing verified runtime behaviour from assumptions and documented compatibility.

This assessment reinforced my understanding that effective AI-assisted development requires clear requirements, meaningful tests, critical evaluation of generated solutions and accountability for the resulting code. AI accelerated implementation, but its suggestions and reported results still needed to be evaluated against the actual requirements and engineering evidence.

### How the work was verified

Codex also assisted with environment setup, refactoring and documentation. The development workflow distinguished failures caused by missing behaviour from setup errors and recorded already-passing examples as regression coverage.

Verification included database lock observations, injected transaction failures, clean installation from lockfiles and browser tests against a real API. For example, the first UI flows passed before a focused keyboard assertion showed that closing a dialog lost focus. The subsequent change closed it before DOM removal. A QA test also exposed the oversized JSON response being classified as a server failure.

The [conversation archive](prompts/README.md) covers Codex only. I chose not to include the separate ChatGPT conversation or a share link.

## Known limitations

Session storage survives refresh and is readable by scripts on the origin. Logout discards local state but does not revoke a copied token. There is no login throttling or purchase idempotency. Check booking history after an interrupted request. Administration lists upcoming events only. Browser verification used Chromium, including mobile emulation. No live deployment is provided. See [security review](docs/architecture.md#identity-and-security) and the [submission checklist](reports/submission.md).
