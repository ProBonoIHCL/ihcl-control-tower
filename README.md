# IHCL S&S Control Tower

Milestone 01: a responsive application shell and a working PostgreSQL/Prisma foundation. No authentication, business tables, demo data or operational features are implemented. This unauthenticated foundation is for local review; it is not ready to expose as an internal production service.

## Requirements

- Windows PowerShell and VS Code.
- Node.js 24 LTS (minimum 22.12), npm and Git.
- Docker Desktop running with Linux containers. Its first-run setup and WSL prerequisites must be complete.

## Start locally

Run these commands from this project directory. A local `.env` may already have been generated during implementation; keep it private.

```powershell
# Only when .env does not exist:
Copy-Item .env.example .env
# Edit .env: choose a unique password and update DATABASE_URL to match.

npm ci
npm run db:up
npm run db:migrate
npm run dev
```

Open <http://localhost:3000>. The six pages render without a database; `/api/health` reports 503 until PostgreSQL is available and configured.

The Compose project is `ihcl-ss-control-tower`; only its `db` service and persistent named volume are used. PostgreSQL binds to localhost on port **55438**. If that port is occupied, change both `POSTGRES_PORT` and the port in `DATABASE_URL` in `.env` before starting. Passwords containing special URL characters must be encoded in `DATABASE_URL`.

```powershell
npm run db:stop   # Stops this project's database and preserves data
npm run db:up     # Starts it again
```

Changing a password in `.env` does not change credentials inside an already initialized database volume. Do not delete a volume to fix this if it holds data; update the database credentials deliberately. No volume-removal command is part of normal setup.

## Verify

```powershell
npm run db:generate
npm run test
npm run lint
npm run typecheck
npm run format:check
npm run build
npx playwright install chromium
npm run test:e2e
npm run test:db
```

Browser tests require a production build and use port 3100 with an intentionally unreachable test database. They start and stop their own server, require no running database, and cover all pages, active navigation, mobile dismissal/focus behavior, overflow, axe accessibility checks and HTTP 503 handling. One desktop test is intentionally skipped because it covers the mobile-only drawer.

`test:db` requires `.env`, a running local PostgreSQL database, the applied baseline and a production build. It verifies a real Prisma SQL query, the recorded baseline migration, a real HTTP 200 health response and HTTP 503 with an unreachable database. It starts temporary servers on free ports and stops them afterward. It refuses remote database hosts.

Automated accessibility checks do not replace keyboard and device review.

## Production build preview

```powershell
npm run build
npm run start
```

Builds and dependency installation do not require database credentials or a running database. Migration and database-check commands do. `/api/health` always performs `SELECT 1` and returns only `{ "status": "ok" }` (200) or `{ "status": "unavailable" }` (503), with caching disabled. It does not return diagnostic details. A green health check indicates connectivity, not migration readiness.

## Structure

```text
src/app/                  Pages, metadata, loading/error states, health API
src/components/layout/    Shared shell and responsive navigation
src/components/ui/        Small shadcn/ui-style component set, Radix drawer
src/components/           Page header and truthful empty state
src/lib/                  Environment validation, Prisma, health and navigation
prisma/                   Empty business schema and baseline migration
scripts/                  Real-database integration verification
tests/unit/               Validation and health-route tests
tests/e2e/                Browser and accessibility tests
docs/                     Milestone scope and implementation notes
```

Only components currently used are included: Button, Card, Badge and a Sheet using the Radix Dialog primitive. Inputs, form fields and dropdowns will be added when there is a real interaction to support. The `components.json` configuration supports future shadcn additions. There are no placeholder business modules.

## Database and Git

Prisma 7 uses `prisma.config.ts`, the `prisma-client` generator and the PostgreSQL driver adapter. The baseline creates the public schema if absent; Prisma records it in `_prisma_migrations`. There are no business tables or seeded records. Never edit an already applied migration; add a subsequent migration.

`.env`, generated Prisma code, dependency folders, builds and test artifacts are ignored. Docker stores data in a project-specific named volume outside the repository. Keep `.env.example` secret-free. Changes are left uncommitted; no remote repository is configured.

Authentication with Better Auth belongs to Milestone 02 and has not been started.
