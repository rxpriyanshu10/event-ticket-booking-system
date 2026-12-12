# Architecture and trade-offs

This is a QA review of the implementation and commit history. It consolidates decisions made during development. The original commits remain the timeline.

## Boundaries

The [Express app](../backend/src/app.ts) composes public routes, a bearer verification boundary and protected feature routers. The browser talks only to /api. One process and one PostgreSQL database let inventory changes and bookings share a transaction. Splitting them into services would require distributed coordination, without an independent deployment need. The trade-off is shared release and database capacity.

Prisma supplies typed records, migrations and normal queries. The shared [event lock](../backend/src/inventory.ts) uses one parameterized tagged SQL query because the transaction needs an explicit row lock. No application request interpolates SQL text. Test-only trigger DDL uses controlled identifiers and numeric fixture IDs. The server owns one client pool for its lifetime. Fixtures and CLI commands disconnect explicitly. Process termination closes server connections, with no custom in-flight shutdown drain.

## Identity and security

The public schema rejects extra fields and assigns USER on the server. Registration and admin creation share Argon2id hashing and select only public fields. Login returns a signed one-hour subject token. Role-free JWTs require a database lookup for admin writes and session restoration, but a stale claim cannot grant a role. Authorization checks occur at request handling time. Deleting an account or changing its role is not a public operation.

The API sets no-store and nosniff, including on rejected requests. An API header cannot substitute for a browser document policy. The [OWASP REST guidance](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html) informed the review. Known parser failures receive fixed messages and unexpected failures return generic 500 responses. A 409 on duplicate registration discloses account existence.

The process binds to loopback. Login and registration are not rate limited. A process-local IP quota would group clients behind the development proxy and reset on restart. Before internet exposure, define trusted proxies and implement [login throttling](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html#login-throttling) with account and source-aware controls, TLS and a document CSP. No remote deployment was tested.

## Relationships and stock

Each booking points to one account and one event. Foreign keys restrict deletion. The database rejects negative amounts or inventory, nonpositive tickets and totals inconsistent with quantity × unit price. A normalized code is globally unique, including after archival. Available seats plus confirmed tickets must fit a signed 32-bit integer so a later cancellation always has room. The application checks this cross-row invariant under the same lock used for purchases. Direct database writes bypass application policy.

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

The lock serializes writes on a popular event. A long wait may reach transaction limits. The design optimizes consistency for this kata. There is no automatic purchase retry or idempotency key.

## Client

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

## Isolation and dependency constraints

Real database tests cost more than mocks and need local provisioning. They exercise SQL constraints, connection privileges, lock waits and rollback directly. Independent roles cannot connect across databases. The test helper verifies the URI, current database, user, host, port and denied development access, then repeats the server check in targeted cleanup. A test-only advisory lock separates collections between suites. The application lock under test is a different lock.

The optional demo command requires the local development URL, role and verified connection identity and rejects production and test modes. It is not an authorization boundary against an operator deliberately mislabelling a cluster. Use separate credentials and infrastructure for any future deployment.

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

The verified dependency path is prisma → @prisma/config → effect. Commit 69076cb limits the override to this parent. The direct database role can create objects in its own schema for migrations. A deployed service could separate migration privileges from runtime access.
