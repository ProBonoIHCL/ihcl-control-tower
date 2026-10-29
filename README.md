# IHCL S&S Control Tower

Milestone 02 adds Better Auth email/password authentication and administrator-managed user accounts to the M01 responsive application shell. Business features and business roles are not implemented. There are no default or demo accounts in the application database.

## Requirements

- Windows PowerShell and VS Code.
- Node.js 24 LTS, npm and Git.
- Docker Desktop running with Linux containers. Its first-run setup and WSL prerequisites must be complete.

## Start locally

Run these commands from this project directory. A local `.env` may already have been generated during implementation; keep it private.

```powershell
# Only when .env does not exist:
Copy-Item .env.example .env
# Edit .env: choose a unique password and update DATABASE_URL to match.
# Generate the authentication secret only if the template placeholder remains:
node --input-type=module -e "import fs from 'node:fs'; import { randomBytes } from 'node:crypto'; const p='.env'; fs.writeFileSync(p,fs.readFileSync(p,'utf8').replace('replace_with_a_unique_random_secret_of_at_least_32_characters',randomBytes(48).toString('hex')));"

npm ci
npm run db:up
npm run db:migrate
npm run auth:bootstrap
npm run dev
```

Open <http://localhost:3000>. Use the exact origin configured in `BETTER_AUTH_URL`. Unauthenticated visitors are redirected to `/login`. PostgreSQL and valid authentication configuration are required for sign-in and private pages. `/api/health` remains a minimal, credential-free connectivity check.

`auth:bootstrap` runs only in an interactive local terminal. Enter the real administrator's name, email and a unique 12–128 character passphrase twice. Password input is masked, never printed and hashed by Better Auth. The command refuses to run if any administrator exists, including a disabled one; it never overwrites an account or promotes an existing email. Concurrent attempts are serialized in PostgreSQL. Do not pass credentials on the command line or place them in scripts. Skip this command after the initial setup.

Existing M01 installations: keep `.env` and the database volume, add a private random `BETTER_AUTH_SECRET` (at least 32 characters) and `BETTER_AUTH_URL=http://localhost:3000`, then run `npm install`, `npm run db:migrate`, `npm run auth:bootstrap`, and restart the development server. The old baseline is preserved.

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
npm run test:auth
npm run lint
npm run typecheck
npm run format:check
npm run build
npx playwright install chromium
npm run test:e2e
npm run test:db
```

Authentication integration tests and browser tests require the project's local PostgreSQL service. Their runner creates a uniquely named `ihcl_ss_m02_test_*` database, applies migrations, runs tests and drops only that temporary database afterward. Browser-only accounts and credentials are generated for that database, never for the application database. The local PostgreSQL user must retain its default local ability to create databases. Do not run tests against production. If a test process is forcibly terminated, an abandoned database with that test prefix may require manual cleanup after confirming no test is running.

Browser tests require a production build and free ports 3100 and 3101. They preserve the M01 route, navigation, overflow and accessibility assertions, with sign-in as their new prerequisite. A second server uses an unreachable database to preserve the HTTP 503 test. They also cover login, refresh persistence, logout/back navigation, authorization, provisioning, recovery, deactivation/reactivation and password change. One desktop case is intentionally skipped because it covers the mobile-only drawer. Screenshots and failure traces contain only disposable test identities and are ignored by Git.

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
src/app/(workspace)/      Protected pages and the existing application shell
src/app/login/            Public sign-in screen
src/app/api/              Health, restricted Better Auth handler and account APIs
src/components/layout/    Shared shell and responsive navigation
src/components/ui/        Small shadcn/ui-style component set, Radix drawer
src/components/           Page header and truthful empty state
src/lib/                  Auth configuration, account rules, Prisma and validation
prisma/                   M01 baseline and M02 authentication migration
scripts/                  Interactive bootstrap and isolated test runners
tests/unit/               Validation and health-route tests
tests/integration/        Real PostgreSQL authentication and account tests
tests/e2e/                Browser and accessibility tests
docs/                     Milestone scope and implementation notes
```

The small existing UI component set now includes an Input, shared password field and Radix account menu. The `components.json` configuration supports future shadcn additions. There are no placeholder business modules.

## Database and Git

Prisma 7 uses `prisma.config.ts`, the `prisma-client` generator and the PostgreSQL driver adapter. M02 adds Better Auth's User, Session, Account, Verification and database rate-limit models. Passwords are library-managed hashes. No business tables or application seed records are added. Never edit an already applied migration; add a subsequent migration.

`.env`, generated Prisma code, dependency folders, builds and test artifacts are ignored. Docker stores data in a project-specific named volume outside the repository. Keep `.env.example` secret-free. Milestones are reviewed and committed locally. No remote repository is configured.

## Account administration and recovery

Sign in as the bootstrapped administrator, then open **Settings → Manage user accounts** (`/settings/users`). Create normal `user` accounts with a name, email and unique initial 12–128 character password. Share credentials only through your organization's approved private channel, separately from public messages or shared documents. Ask the recipient to change the password at first sign-in. The form clears the password after a successful operation; the application never logs or returns the password. These administrator-set credentials remain valid until changed; this is not an expiring invitation service.

For recovery, verify the person's identity using your company's approved process, select **Reset password**, set a new unique password and deliver it privately. This is an authenticated administrator-controlled reset, not a public recovery link. Every existing session is revoked in the same database transaction. The recipient should change the replacement password after signing in. Disabling a user also revokes all sessions; reactivating permits a new sign-in without reviving old sessions. The last active administrator and the signed-in administrator's own account cannot be disabled.

Signed-in users can change their own password at `/settings/password`; the current password is required and other sessions are revoked. The account menu shows the real user's details and supports sign-out.

## Local and production security

- Better Auth 1.7.14 handles hashing, database sessions, cookie signing and its normal origin/CSRF protections. Application mutation APIs additionally require the configured origin and JSON requests. Sessions expire after seven days, with normal library refresh behavior; cookie caching is disabled so revocation is checked against PostgreSQL.
- Public signup is disabled. Only sign-in, sign-out, session retrieval and password change are mounted on the auth HTTP handler. Admin operations use separately authorized application APIs; impersonation, deletion, public recovery and role-changing endpoints are not exposed. Only `admin` and `user` account types exist.
- Session cookies are HttpOnly and SameSite=Lax. Local localhost HTTP uses non-Secure cookies; configure an HTTPS `BETTER_AUTH_URL` for deployment to enable Secure cookies. Remote HTTP origins, placeholder secrets and weak secrets are rejected. Supply production secrets through the deployment's private secret store.
- Login allows ten attempts per minute per connecting IP, stored in PostgreSQL and enabled locally as well as in production. Deploy behind a trusted proxy that overwrites `X-Real-IP`, blocks direct origin access and terminates HTTPS. Client-supplied IP headers must not be trusted by the deployment. Rate limiting is a basic abuse control, not a substitute for corporate access policy.
- Private responses disable caching. Sign-out navigates out of the private application, and restored browser pages revalidate. APIs independently check database-backed sessions and privileges.
- Production deployment must comply with IHCL's IT authentication, MFA/SSO, hosting, credential-delivery and recovery policies. Password-only local authentication is not a claim of corporate production approval. SSO and MFA integration are outside M02.

See [M02 implementation notes](docs/milestone-02.md). M03 has not begun.
