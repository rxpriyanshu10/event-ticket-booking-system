# Assessment verification

Checked the four-page Event Ticket Booking System kata against the code, tests and Git history on 13 December 2026. Paths below are relative to [backend](../backend) for server code and [frontend](../frontend) for UI code. Server test names refer to tests/*.test.ts. UI assertions are in [App.test.tsx](../frontend/src/App.test.tsx) and [the browser workflow](../frontend/e2e/workflow.spec.ts). See the [execution report](test-report.md) for measured results.

## Mandatory application

| Requirement | Implementation | Evidence | Status and limits |
|---|---|---|---|
| REST service on allowed stack with durable DB | src/app.ts, server.ts, prisma/schema.prisma, migrations | Fresh PostgreSQL migrations, Supertest suites and live proxy smoke | Pass, local PG 19 exercised |
| Register and log in, token security on all protected routes | src/auth.ts, accounts.ts, authenticate.ts and app.ts middleware order | registration, login, authentication including invalid/expired JWTs and injected role | Pass, no revocation endpoint |
| Admin POST /api/events, unique ID/code, name, venue, category, timestamp, price and seats | src/events.ts, Event constraints | events tests persist fields, normalize codes, compete on inserts and reject invalid inputs | Pass |
| GET /api/events lists all upcoming events | events.ts startsAt predicate and ordering | events tests for exact start, sold out, empty, ties | Pass |
| GET /api/events/search by name, venue, category, date and price | events.ts query filters | events combined, single, inverted, escaped and inclusive ranges, real browser filtering | Pass, India calendar days |
| Admin PUT /api/events/:id and duplicate code rejection | events.ts metadata, unique index | events own/conflicting codes, bookings reschedule race, browser edit | Pass, full metadata only |
| Admin DELETE /api/events/:id | events.ts deletion transaction | events removal, bookings archive/race, browser rejection then deletion | Pass, confirmed tickets block deletion |
| Admin POST /api/events/:id/add-seats | events.ts increment under lock | events positive quantity, overflow and concurrency, browser 5 → 7 | Pass |
| POST /api/events/:id/book, whole positive quantity, reject insufficient inventory and past events, unchanged seats on error | src/bookings.ts and inventory.ts | bookings invalid input, contested seats, exact start, post-wait clock, rollback | Pass |
| Persist user, event, count, price at purchase × count, time and status | Booking table, restrictive FKs, bigint check | bookings maximum product, zero price, racing price change and history | Pass |
| GET /api/bookings/me returns caller's history | bookings.ts userId predicate | bookings mixed owners and statuses, rejected selector | Pass |
| POST /api/bookings/:id/cancel owner only, before start, once, release exact quantity | bookings.ts conditional update and increment | bookings other user/admin, parallel cancel, cutoff, rollback | Pass |
| React SPA, HTML5, CSS3, Tailwind, appealing responsive UX | index.html, src/main.tsx, style.css, Poster.tsx and Vite plugin | Built assets, browser overflow assertions, reviewed screenshots | Implemented, visual quality remains subjective |
| Register/login forms | Auth.tsx and App.tsx | UI validation, redirect and session tests, real registration and login | Pass |
| Upcoming dashboard and search/filter | Discover.tsx and Search.tsx | UI tests for all seven fields, stale replies, empty, error and retry | Pass |
| Book per event, quantity choice, disabled sold out/started | Discover.tsx, Book.tsx and format.ts | UI time boundary, limits, maximum and conflict, two-ticket browser booking | Pass, server rechecks time |
| Personal bookings and eligible cancellation | History.tsx | UI past/cancelled/confirmed cases, original totals and cancellation in browser | Pass |
| Admin forms for create/update/delete/add seats | Admin.tsx and App.tsx | UI payload checks and real admin workflow including denied ordinary user | Pass, upcoming events only |

## Process and deliverables

| Requirement | Location and evidence | Status and limits |
|---|---|---|
| TDD, frequent descriptive commits and meaningful coverage | Git pairs in README, refactors 326b85d and b1bf142, measurements in test report | Evidenced, Git alone cannot prove execution of every historical test |
| Clean, understandable, documented code and SOLID | Feature routes, shared lock, API client, components and [architecture](../docs/architecture.md) | Reviewed, qualitative judgment |
| Fresh original repository after receipt, no copying | Single root 6aa25e5 dated 12 Dec 2026 22:54:52 IST, original foundation tree and project-specific history | No reuse observed. Candidate must confirm receipt timing and originality |
| AI co-authors with two blank lines | Git message and trailer scan, first four commits credit both tools | Format verified. Human confirmation needed for any additional tool use |
| README explanation, setup, screenshots | [README](../README.md), isolated checkout and 16 captures | Pass |
| My AI Usage, workflow reflection and interview discussion | [Candidate reflection](../README.md#my-ai-usage) and representative commits | Reflection included. Interview discussion remains with the candidate |
| Actual test report | [Results](test-report.md) and compact JSON | Pass |
| Every AI chat in native format or public share link under prompts/ | [Inventory](../prompts/README.md) | Partial. Codex requires final sync and privacy review. The candidate excluded the separate ChatGPT conversation |
| Public repository or verified bundle link | [Release checklist](submission.md) | Pending candidate choice and submission |

## Optional and project-specific

Live deployment is optional and absent. The extra identity route, local demo, admin CLI, INR/IST conventions, lock protocol, archival policy, exact error codes and specific test tools are engineering choices. The PDF sets no numeric coverage threshold. No extra credit is assumed.
