# Event Ticket Booking System

This Incubyte TDD assessment will let users discover events, book tickets and
cancel eligible bookings. Administrators will manage events and seat availability.

The backend currently implements registration and login. The test suite exercises
the Express app directly with Supertest and an isolated PostgreSQL database.

## Development

From the repository root, use Node.js 22.21.1 and npm 10.9.4 to reproduce the setup.

```sh
cd backend
npm ci
npx prisma generate
npm run typecheck
```

After the database setup below, run `npm test` or `npm run test:watch`.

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
Only the tests mount a protected route at this stage.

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
