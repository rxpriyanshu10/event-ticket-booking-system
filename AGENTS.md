# Event Ticket Booking System

The candidate owns the design and must be able to explain and change every submission.
Distinguish assessment requirements from assumptions. Explain trade-offs, obtain approval
for significant design or scope changes, and record decisions when they are made.

## Test-driven development

- Work on one approved, coherent behaviour at a time. Specify all acceptance expectations
  in tests before writing production behaviour. Set up necessary test infrastructure first.
- Run the test and inspect the failure. An infrastructure error is not a business-rule Red.
  Keep examples that already pass as regression coverage. Never manufacture a failure.
- Implement the smallest correct operation. Never introduce insecure or inconsistent
  intermediate states or weaken a correct test to accommodate a defect.
- Run relevant regression tests. Refactor only while green and rerun the tests afterward.
  Report actual results, including failures and checks that could not run.

## Design and data

- Use strict TypeScript and a feature-oriented modular monolith. Let boundaries emerge
  from concrete needs. Avoid generic repositories, speculative interfaces, base
  controllers and dependency injection containers.
- Use Express, Zod, PostgreSQL and Prisma. Explain and verify constraints, transaction
  boundaries and concurrency using real PostgreSQL. Use parameterized SQL when clearer
  or safer for a concurrency-sensitive operation.
- Enforce authorization on the server. Public registration creates ordinary users only.
  Hash passwords with Argon2id. Never store or return plaintext passwords.
- Preserve booking history and booking-time totals. Deduct seats and create the booking
  atomically. Cancel and restore seats atomically, exactly once.
- Isolate development and test databases with separate restricted roles. Never fall back
  to development credentials. Verify the connected local test database and role before
  targeted cleanup of test-owned data. Abort on ambiguity. Never reset development or
  production data. Keep credentials out of Git, logs, documentation and AI prompts.

## Review and attribution

- Within the explicitly approved authentication batch, review diffs and verification
  results and commit small Red, Green, regression and justified refactoring steps
  without separate approvals. Commit already-passing examples as regression coverage.
  Resolve routine details within the agreed scope. Pause for significant unresolved
  decisions, security issues, infrastructure blockers or ambiguous requirements.
- This authorization ends when the authentication batch is complete. Outside it,
  present the diff, results and proposed message for explicit approval before each
  commit. Always obtain separate permission for remote actions.
- Preserve genuine Red and Green commits. Commit refactoring only when justified.
  Never fabricate or backdate work, results, reasoning or personal reflections.
- Preserve complete native AI histories for every session under `prompts/` for submission.
  Keep original formats. Only redact credentials, personal information and local paths.
  Keep the README's My AI Usage section accurate.
- Credit each contributing AI tool on every assisted commit. Leave two empty lines
  after the body. When both tools materially contributed, include both trailers together.

  ```text
  Co-authored-by: ChatGPT <AI@users.noreply.github.com>
  Co-authored-by: OpenAI Codex <AI@users.noreply.github.com>
  ```

Implement only approved scope. Defer optional deployment until mandatory work is verified.
