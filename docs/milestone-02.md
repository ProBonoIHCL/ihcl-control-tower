# Milestone 02 — Authentication and user accounts

Better Auth 1.7.14 and its matching Prisma adapter provide email/password authentication, signed HttpOnly cookies, persistent PostgreSQL sessions and established admin operations. Public signup is disabled. There is no custom password cryptography, email delivery, invitation system or business-role model.

## Boundaries

- `/login` is public. The six original workspace routes are protected on the server, in both the shared layout and the page entry points.
- `/settings/password` requires a current user. `/settings/users` requires an administrator; ordinary users return to Settings. User administration APIs independently return 401 or 403 as appropriate.
- `/api/auth/[...all]` mounts only sign-in, sign-out, current session and password change. The admin plugin's deletion, impersonation, role-changing and other unused endpoints are inaccessible over HTTP. Admin plugin permissions are also restricted.
- `/api/users` lists a bounded page of safe account fields or creates a normal account. `/api/users/[id]` permits only disable, reactivate and authenticated password recovery. Origin and content-type checks apply to mutations.
- Account changes and initial bootstrap use a short PostgreSQL transaction with one advisory lock. This prevents concurrent bootstrap/last-administrator races and makes disabling or recovery atomic with session revocation. Authentication checks are repeated inside the transaction.
- The core Better Auth models and admin fields are retained, including the plugin's optional impersonation column; the capability itself is not mounted or permitted.

Bootstrap is local and interactive, with masked password confirmation. It refuses existing administrators or existing emails and never promotes arbitrary accounts. No real or default administrator has been seeded; the owner supplies their own credentials through `npm run auth:bootstrap`.

Administrator-entered initial/replacement credentials are delivered through an approved private channel and changed by the recipient. They are not stored in plaintext, returned by APIs or logged. Recovery is administrator-controlled rather than an unauthenticated reset endpoint. Lost access to the sole administrator requires an IT-approved operational recovery procedure; the bootstrap command deliberately does not overwrite that identity.

## Verification design

The M01 unit and browser checks are retained. Shell tests now sign in first because the routes intentionally became private. Real PostgreSQL tests and browser tests run in separately generated, disposable databases and never seed or clear application accounts. A separate browser-test server retains the original unreachable-database check. The reusable loading state is scoped to account administration so unrelated not-found responses can retain their HTTP 404 status.

Browser coverage uses Chromium desktop and mobile emulation; it does not certify physical devices or corporate production authentication policy. The existing ESLint 9 plugin compatibility constraint remains documented in M01 notes. Business features, teams and project permissions remain outside this milestone.

Verified again before the approved local commit on 29 October 2026: 11 unit tests, 16 PostgreSQL integration tests and 19 browser tests passed, with one intentional desktop skip for a mobile-only drawer case. Lint, strict type checking, formatting and the production build passed. Both migrations are applied, a live-database/schema comparison detected no drift, and real health checks returned 200/503 as expected. Browser tests replay the original session cookie after recovery and deactivation: protected pages redirect to login and protected APIs return 401 immediately. Unauthorized recovery and role changes, public signup and impersonation are denied server-side. Desktop/mobile login and account-administration screenshots were inspected during implementation. The application database contains zero accounts, and temporary test databases are removed by their runners. No remote or push was created, and M03 has not begun.

Official references used:

- [Better Auth Next.js integration](https://better-auth.com/docs/integrations/next)
- [Admin plugin](https://better-auth.com/docs/plugins/admin)
- [Database rate limiting](https://better-auth.com/docs/concepts/rate-limit)
- [Prisma adapter](https://better-auth.com/docs/adapters/prisma)
