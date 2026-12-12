# Eventline test report

13 December 2026 · Application and tests at cb804a1 · Windows x64 · Node 22.21.1 · npm 10.9.4 · TypeScript 7.0.2 · PostgreSQL 19.0 · Prisma 7.10.1 · Vitest and coverage-v8 5.1.2 · Playwright 1.62.0 with Chromium 151.0.7922.34.

## Results

| Suite | Files | Passed | Failed | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|---:|---:|---:|
| Backend | 7 | 118 | 0 | 86.11% (248/288) | 78.48% (135/172) | 93.61% (44/47) | 85.18% (207/243) |
| Frontend | 1 | 21 | 0 | 91.25% (240/263) | 87.61% (198/226) | 87.35% (76/87) | 92.88% (222/239) |
| Playwright | 1 | 2 | 0 | — | — | — | — |

141 executions across nine files. The same browser scenario runs twice. Reruns for coverage and clean setup do not increase this count. [Machine-readable V8 summary](coverage.json) retains per-file counters with repository-relative names within each package. Coverage measures Vitest only.

## Reproduction

Follow [setup](../README.md#getting-started) first. Run commands sequentially from the indicated directory. Both applications passed type checking and production builds. Both full and production-only npm audits in each directory reported zero known vulnerabilities at verification time.

```powershell
# backend
npx prisma validate
npx prisma generate
foreach ($stage in 'development','test') {
  $env:NODE_ENV = $stage
  npx prisma migrate status
  npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
}
Remove-Item Env:NODE_ENV
npm test
npm run coverage
npm run typecheck
npm run build
npm audit
npm audit --omit=dev

# frontend
npm test
npm run coverage
npm run typecheck
npm run build
npm audit
npm audit --omit=dev
npm run e2e
```

The coverage scripts include all application TS/TSX under src, including unimported entry points. Dependencies, external tests, configuration and build output are outside that scope. Generated Prisma code, test files and the DOM setup are excluded because they are tooling or harnesses. Local coverage/ directories include the full JSON maps. Large transient outputs stay out of Git.

## What was exercised

- Supertest and real PostgreSQL covered all eleven routes and the identity lookup. Tests reject role injection, forged or expired tokens, stale admin claims, cross-user history selection and cancellation by another user including an admin. Password verification checks Argon2id and exact public fields.
- [Contention tests](../backend/tests/bookings.test.ts) hold the event from a separate connection. They observe blocked backends through pg_blocking_pids before release. Two buyers for one seat yielded one success, four for two yielded two, and four for four yielded four. Concurrent cancellation restored once. Competing price, schedule, deletion, addition and purchase operations checked both database state and HTTP results.
- Two test-only triggers forced real failures at the booking insert and cancellation seat restoration. A nontransactional sequence proved the first write was visible before failure. Assertions checked rollback of the deduction and status change. These are injected database faults, not observed production incidents.
- Both schemas were current with zero Prisma drift. All four migration checksums in each database matched the SQL files. Identity and privilege checks found no elevated privileges or cross-database CONNECT. Both actual cross-connections failed with SQLSTATE 42501. Final counts were zero users, events, bookings and probe triggers in each original database.
- UI tests used mocked HTTP for deterministic limits, deadlines, delayed results and error handling. New regression cases preserved the maximum historical total after a cancellation conflict, prevented retry on a lost booking response and checked account switching while the next history request remained pending.
- [Browser workflow](../frontend/e2e/workflow.spec.ts) used live API and storage at 1440 × 960 and 390 × 844 in America/New_York. It covered registration, both roles, 403, event creation and filtering, exact totals, seats 5 → 3 → 5 → 7, conflict on reschedule/deletion, changed event price with unchanged booking totals, cancellation, archival and logout. Tab, Enter, Escape, restored focus and page width assertions passed. All 16 tracked captures had matching dimensions against the clean rerun. Differences included run-specific event codes, booking identity/time and registration input rendering. [Screenshots](../docs/screenshots) are the actual prior captures.
- The parser test reproduced a 500 for an oversized request. The fix returns 413, with 415 for unsupported encodings. The header test reproduced missing no-store on login. It now passes for login, private history and authentication rejection with nosniff as well.

## Clean checkout

A Git archive omitted ignored dependencies, generated clients, settings and build products. Both npm ci installs succeeded with the committed lockfiles, using the local npm cache where available. Prisma generation succeeded without an existing .env. The code at b41f768 was installed and built, then the archive was refreshed at cb804a1 for the three additional UI regression cases. Dependencies and production code were identical.

A separate password-protected PostgreSQL cluster used loopback port 55439 to avoid disturbing 5432. Only the disposable setup SQL and demo guard needed port substitution. Both databases applied all four migrations. The admin command created one administrator. Running demo twice left nine events and no fixtures in the temporary test database. Temporary credentials were generated privately. Restored unmodified source used npm start and npm run dev -- --host 127.0.0.1 --strictPort. Vite served HTTP 200 and proxied anonymous events 401, registration 201, login 200 and authenticated listing 200 with nine events.

The unmodified automated suites used the existing restricted **test** URL on 5432, as required by the guard. They passed from the archive as well. Both temporary servers and the separate cluster were stopped and the disposable files removed. This verifies a clean checkout on this machine, not a new operating system or a second unmodified cluster on the occupied port.

## Limits and coverage review

All 56 statements and 26 branches of bookings.ts and both statements of inventory.ts ran. Remaining server gaps include CLI entry points exercised separately, unexpected error propagation and Prisma fallback mapping. Client gaps include decorative poster branches, native dialog events exercised in Chromium, startup, price overflow messaging and some failure paths. No threshold is imposed. No coverage percentage establishes correctness under arbitrary load. Firefox, WebKit, physical devices, assistive technology, load testing and independent penetration testing were outside this run.
