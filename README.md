# Event Ticket Booking System

This Incubyte TDD assessment will let users discover events, book tickets and
cancel eligible bookings. Administrators will manage events and seat availability.

Only the backend development tools are set up. There is no application, database
schema or test suite yet.

## Development

From the repository root, use Node.js 22.21.1 and npm 10.9.4 to reproduce the setup.

```sh
cd backend
npm ci
```

Run `npm test` once or `npm run test:watch` during development. Use `npm run typecheck`
for strict TypeScript checking. Until source and tests are added, these checks
have no inputs and the one-shot commands exit unsuccessfully.

## Database decision

We chose native PostgreSQL for fast, repeatable local tests without depending on
a hosted service. Development and tests will use separate databases and restricted
roles with the same migrations. Environment-based connections will allow hosted
PostgreSQL later. No database is required to install the development tools.

## My AI Usage

I used ChatGPT for requirements analysis, architecture evaluation, workflow design
and proposal review. OpenAI Codex inspected the local environment and helped set up
TypeScript, Vitest and the repository instructions.
