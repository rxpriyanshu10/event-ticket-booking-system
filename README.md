# Event Ticket Booking System

This Incubyte TDD assessment will let users discover events, book tickets and
cancel eligible bookings. Administrators will manage events and seat availability.

The backend has a route-free Express app and a Prisma User migration. There are
no registration endpoints or acceptance tests yet.

## Development

From the repository root, use Node.js 22.21.1 and npm 10.9.4 to reproduce the setup.

```sh
cd backend
npm ci
npx prisma generate
npm run typecheck
```

Use `npm test` or `npm run test:watch` once tests exist.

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
role and database before deleting only the user with its generated test email.

We retained PostgreSQL 19.0 locally after Prisma 7.10.1 passed migration, query,
unique constraint, transaction commit and rollback, and targeted cleanup checks.
These results cover the operations exercised locally. The
[Prisma 7 support matrix](https://www.prisma.io/docs/orm/v7/reference/supported-databases)
lists PostgreSQL through version 18. Official support for 19 remains unconfirmed.

## My AI Usage

I used ChatGPT for requirements analysis, architecture evaluation, workflow design
and proposal review. OpenAI Codex inspected the local environment and helped set up
TypeScript, Vitest, database provisioning, Prisma and the Express test boundary.
