# Eventline · Event Ticket Booking System

This Incubyte TDD assessment implements registration, login, event discovery,
administrator event management, ticket booking, history and cancellation.
Supertest exercises the Express API against an isolated PostgreSQL database.
The supporting authenticated GET /api/auth/me returns { id, email, role } from
the database, or 401 for an invalid session or missing account. This extra route
lets a refreshed browser display current permissions without changing login or
embedding roles in signed tokens. Each administrative write still checks the database.

## Development

From the repository root, use Node.js 22.21.1 and npm 10.9.4 to reproduce the setup.

```sh
cd backend
npm ci
npx prisma generate
npm run typecheck
```

After the database setup below, run `npm test` or `npm run test:watch`.
Run `npm start` from `backend` to compile and start the API on
`http://127.0.0.1:3000`. Set `PORT` to change the port. Stop it with Ctrl+C.

## Eventline web app

After provisioning and migrating both local databases and starting the API,
open a second terminal from the repository root.

```sh
cd frontend
npm ci
npm run dev
```

Open the local URL Vite prints (normally http://localhost:5173). Register and
then log in. Vite forwards /api to 127.0.0.1:3000. Use the default API port or
update the proxy in frontend/vite.config.ts. The production build expects the
same origin, with /api routed to Express and browser routes falling back to
index.html. No frontend secret or host-specific build setting is needed.

### Optional demonstration

Run `npm run demo` from backend to add nine fictional events to the verified
local development database. Dates start three days ahead. A seven-day period
number in each code permits a fresh lineup each week. Existing codes are
skipped, so running it again in the same period preserves inventory and edits.
It never runs at startup. To manage events, follow **Provision an administrator**
below, then log in with that account. The dashboard manages the same upcoming
collection as discovery. It does not offer past-event management.

### Verification

Install both packages and generate Prisma as described above. Run backend tests
from backend. From frontend use the following commands.

```sh
npm test
npm run typecheck
npm run build
npx playwright install chromium
npm run e2e
```

Vitest and React Testing Library exercise user interactions with mocked HTTP.
Playwright builds the client and a separate server fixture, then runs Chromium
at 1440 × 960 and 390 × 844 in America/New_York. No development server is used.
The fixture requires the guarded local test database, takes the shared event
fixture lock and serves the build and API together on a random loopback port.
It uses disposable accounts, a fresh signing key and a unique event prefix.
Cleanup rechecks the database before deleting owned records. Browser captures
are written to ignored frontend/test-results. Run the suite with both local
databases configured and migrated, without overriding connection variables.

### Client decisions

- React Router separates public forms and protected screens. A session-scoped
  TanStack Query cache shares inventory across screens. Search waits 250 ms,
  keys each request by its URL and aborts superseded reads. Writes refresh
  affected records. Component state handles forms and pending submissions.
- Memory-only tokens would lose login on reload. Session storage supports reloads
  within a tab, without long-lived local storage. Scripts on the origin can
  read the bearer token, so XSS remains a risk. Avoid untrusted scripts and
  rendered HTML. Authorization headers are explicitly attached to API calls.
  HttpOnly cookies would reduce token extraction risk but require changing the
  server and handling CSRF for automatically sent credentials. Logout removes
  the tab token and discards the cache. A copied token remains usable until expiry.
  Protected 401 responses send the user back to login.
- Prices entered as INR are parsed by decimal digits into bounded integer
  paise. Totals use BigInt, including history strings. Indian calendar filters
  go to the server unchanged. Admin inputs use +05:30 and display uses
  Asia/Kolkata. Local timers update eligibility, with final checks at the server.
  If a booking request loses its response, inspect My bookings before retrying.
- Category artwork uses original inline SVG. Fonts and icons ship locally.

### Browser evidence

![Upcoming events in Eventline](docs/screenshots/desktop-discover.png)

The [screenshot directory](docs/screenshots) contains desktop and mobile
captures of registration, login, discovery, search, booking, history,
administration and creation from the isolated Playwright run. The events
are fictional fixtures. IDs and dates change on subsequent runs.

On 13 December 2026 with Node 22.21.1 and PostgreSQL 19, the backend passed
116 tests and the frontend passed 18. Both Chromium workflows passed,
including keyboard focus restoration, 403 authorization, deletion and rescheduling conflicts,
inventory restoration and historical pricing. Both builds and TypeScript
checks passed. Full and production npm audits reported zero known vulnerabilities
for each package. Both databases matched the schema and all four migration
checksums. Neither contained any users, events or bookings after verification.

## Frontend API reference

Use JSON under `/api`. Send `Authorization: Bearer <token>` except on register
and login. All protected routes can return 401. Admin routes can also return
403. Errors have shape `{ error: string }`. Malformed JSON or invalid input
can return 400. Unexpected server failures return 500.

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

## Authentication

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
on writes.

## Event API

All six routes require a bearer token. The four writes require an administrator.

| Method and path | Behaviour |
| --- | --- |
| `POST /api/events` | Create an event from all seven fields below. Returns 201 and the event including its generated integer ID. |
| `GET /api/events` | Return a JSON array of upcoming events in ascending start time and then ID order. |
| `GET /api/events/search` | Filter the same collection. Empty results return 200 and an empty array. |
| `PUT /api/events/:id` | Replace all six metadata fields. Omit `availableSeats` or the request fails. Returns the updated event. |
| `DELETE /api/events/:id` | Return 204 for physical deletion or archival, 409 while tickets are confirmed. |
| `POST /api/events/:id/add-seats` | Send only `{"seats": 10}` with a positive integer. Returns the updated event. |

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

### Booking history policy

We chose to physically delete events with no history, reject deletion with
confirmed bookings and archive events with only cancelled history. Archived
events retain their unique code and disappear from public collections and event
operations. No booking is cascade-deleted. Confirmed tickets also prevent changing
the start instant. Other details, including price, remain editable. History shows
current event metadata and the original purchase amounts.

## Booking amounts

Bookings store the unit price at purchase as well as the total, so a subsequent
event price change cannot rewrite either amount. PostgreSQL checks that tickets
are positive, unit price is nonnegative and the total matches the product.
The largest possible product is 2,147,483,647² = 4,611,686,014,132,420,609 paise.
It fits a signed PostgreSQL bigint but exceeds JavaScript's safe integer range.
We multiply using JavaScript BigInt and send `totalPaise` as a base-10 JSON string.
The other integer fields fit safely in JSON numbers. Decimal arithmetic would add
conversion work without improving precision for whole paise.

### Transaction order

Booking uses a Prisma interactive transaction at PostgreSQL's default Read Committed
isolation. A conditional Prisma decrement with RETURNING can protect the seat count
and return a price. A timestamp supplied before that statement can become stale
while it waits. Instead, a parameterized SELECT FOR UPDATE locks the event first.
The app samples its UTC clock immediately after acquiring the lock and requires
that instant to precede the start. This is the eligibility and booking time, not
the later commit time. The lock protects the price and seats through the decrement
and booking insert. A failed insert rolls back the decrement.

Updates, seat additions, deletion and cancellation acquire the same event lock.
The cancellation lookup first checks ownership without taking a booking lock.
After acquiring the event lock it checks the cutoff and conditionally changes
CONFIRMED to CANCELLED. Only a successful transition restores seats, in that
same transaction. This order prevents a booking lock followed by an event lock.
The tests hold the event from a separate connection and observe blocked backend
processes before release. Test-only triggers fail the second write and use a
nontransactional sequence to prove that the first write was visible before rollback.

## Local PostgreSQL

We chose native PostgreSQL for fast, repeatable local tests without depending on
a hosted service. Use a fresh local instance on port 5432. From `backend`, run
the following once in PowerShell with PostgreSQL command line tools on PATH.
Enter the administrator password only at the hidden psql prompts.

```powershell
if (Test-Path .env) { throw "Local settings already exist" }
psql -X -W -h 127.0.0.1 -p 5432 -U postgres -d postgres -f .\prisma\setup-local.sql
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
role and database before deleting only the user with its generated test email
and events with its unique code prefix. Event collection fixtures take a
test-only advisory lock so parallel suites do not see each other's events.

The app requires a private `JWT_SECRET` containing 32 cryptographically random bytes
encoded as 64 hex characters. From `backend`, append one to the ignored local file
after provisioning. Tests use temporary keys. Never share the file or reuse the key
across environments.

```sh
node -e "const fs=require('node:fs'); if (!Object.hasOwn(require('node:util').parseEnv(fs.readFileSync('.env','utf8')), 'JWT_SECRET')) fs.appendFileSync('.env','\nJWT_SECRET='+require('node:crypto').randomBytes(32).toString('hex')+'\n')"
```

We retained PostgreSQL 19.0 locally after Prisma 7.10.1 passed migration, query,
unique constraint, transaction commit and rollback, and targeted cleanup checks.
These results cover the operations exercised locally. The
[Prisma 7 support matrix](https://www.prisma.io/docs/orm/v7/reference/supported-databases)
lists PostgreSQL through version 18. Official support for 19 remains unconfirmed.

Prisma 7.10.1's configuration package pins Effect 3.20.0. We found no application
path decoding untrusted input through Effect's affected template literals.
We tested a scoped override to 3.22.1 for
[GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw).
This departs from the upstream pin. Recheck generation, migrations and tests
when upgrading Prisma and remove the override once the pin is patched.

## Provision an administrator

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

## My AI Usage

I used ChatGPT for requirements analysis, architecture evaluation, workflow design
and proposal review. OpenAI Codex inspected the local environment and helped set up
TypeScript, Vitest, database provisioning, Prisma and the Express test boundary.
I also used Codex to write and run the authentication tests, implement registration,
login and token verification, and check database isolation and cleanup.
I used Codex to investigate the Effect advisory, test a scoped dependency update,
and develop admin provisioning and event operations through incremental tests.
I used Codex for transaction design, PostgreSQL lock and rollback tests, booking
and cancellation implementation, event history policies and server verification.
Codex also assisted with the session identity endpoint, optional demo command,
React components, original category illustrations, component and Playwright
tests, screenshot review, keyboard focus correction and verification.
