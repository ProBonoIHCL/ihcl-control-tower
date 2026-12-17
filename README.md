# IHCL S&S Control Tower

An internal web app for one department to plan and track delivery work. It answers one question for every task: **whose court is the ball in right now?**

Managers create projects, milestones and tasks, then assign them. Employees accept work, track time, report blockers and submit it for review. Reviewers approve the work or ask for changes. Managers and Department Heads see reports. Everyone gets in-app notifications and a personal **My Work** page listing what needs their action.

> **New here?** Read this file top to bottom once. Then follow [First-time setup](#first-time-setup). For exactly how each feature behaves, see the [User guide](docs/user-guide.md).

---

## Contents

1. [Current status](#current-status)
2. [Tech stack](#tech-stack)
3. [First-time setup](#first-time-setup)
4. [Everyday use](#everyday-use)
5. [Troubleshooting](#troubleshooting)
6. [Command reference](#command-reference)
7. [Project layout](#project-layout)
8. [Core concepts](#core-concepts)
9. [Testing](#testing)
10. [Database and migrations](#database-and-migrations)
11. [Security](#security)
12. [Deploying to production (not done yet)](#deploying-to-production-not-done-yet)
13. [Known limitations](#known-limitations)
14. [Further documentation](#further-documentation)

---

## Current status

| Area                                               | State                                                                             |
| -------------------------------------------------- | --------------------------------------------------------------------------------- |
| Features (milestones M01–M13)                      | **Done.** Works locally, with automated tests.                                    |
| M14.1 hardening (form safety, migration checksums) | **Done.**                                                                         |
| Production deployment (M15)                        | **Not started.** The app runs only on a developer machine today.                  |
| Daily deadline-reminder scheduler                  | **Not set up.** It is part of M15, see [Deadline reminders](#deadline-reminders). |
| SSO / MFA                                          | **Not implemented.** Sign-in is email + password only.                            |
| Remote Git repository                              | **None.** All history is in the local `.git` folder on this machine.              |

The application database starts empty. There are no demo accounts or sample data. The first administrator is created by hand (see step 5 below).

## Tech stack

| Layer          | Technology                                                                        |
| -------------- | --------------------------------------------------------------------------------- |
| Web framework  | Next.js 16 (App Router) + React 19, TypeScript 6                                  |
| Styling / UI   | Tailwind CSS 4, a small shadcn/ui-style component set, Radix UI, lucide icons     |
| Database       | PostgreSQL 18, run locally in Docker                                              |
| Data access    | Prisma 7 (`prisma-client` generator + `pg` driver adapter)                        |
| Authentication | Better Auth 1.7 (email/password, database sessions, admin plugin)                 |
| Validation     | Zod 4                                                                             |
| Tests          | Vitest (unit + integration against real Postgres), Playwright (browser, axe a11y) |
| Tooling        | ESLint, Prettier, Node.js 24                                                      |

> **Note for AI coding assistants and developers:** this Next.js version has breaking changes compared with older releases. Check `node_modules/next/dist/docs/` before relying on remembered APIs (see `AGENTS.md`).

---

## First-time setup

These steps are for a Windows machine using PowerShell in VS Code. On macOS or Linux the commands are the same, apart from `Copy-Item`.

### 1. Install the prerequisites

- **Node.js 24 LTS** (includes npm). Check with `node -v`.
- **Git.**
- **Docker Desktop**, with Linux containers and WSL 2 set up. Open it once and finish its first-run setup.

### 2. Get the code

Copy the whole project folder, or clone it if it has since been pushed to a Git remote. You do **not** need `node_modules`, `.next` or `test-results`, because they are regenerated.

### 3. Create your `.env` file

`.env` holds the database password and the authentication secret. It is **git-ignored and must never be committed or shared in chat or email.**

```powershell
Copy-Item .env.example .env
```

Then edit `.env`:

1. Replace `replace_with_a_unique_local_password` with a strong password. It appears **twice**: in `POSTGRES_PASSWORD` and inside `DATABASE_URL`. Stick to letters and digits, or URL-encode any special characters in `DATABASE_URL`.
2. Generate the authentication secret:

   ```powershell
   node --input-type=module -e "import fs from 'node:fs'; import { randomBytes } from 'node:crypto'; const p='.env'; fs.writeFileSync(p,fs.readFileSync(p,'utf8').replace('replace_with_a_unique_random_secret_of_at_least_32_characters',randomBytes(48).toString('hex')));"
   ```

| Variable             | Meaning                                                                      |
| -------------------- | ---------------------------------------------------------------------------- |
| `POSTGRES_USER`      | Database user created by the Docker container                                |
| `POSTGRES_PASSWORD`  | That user's password (only applied the **first** time the volume is created) |
| `POSTGRES_DB`        | Database name                                                                |
| `POSTGRES_PORT`      | Port on your machine (default **55438**, bound to localhost only)            |
| `DATABASE_URL`       | Full connection string the app uses. Must match the four values above.       |
| `BETTER_AUTH_URL`    | Exact address you open in the browser, e.g. `http://localhost:3000`          |
| `BETTER_AUTH_SECRET` | Random secret (≥ 32 chars) used to sign session cookies                      |

### 4. Install dependencies and set up the database

Start **Docker Desktop** first and wait until it says it is running.

```powershell
npm ci               # install exact dependency versions (also generates the Prisma client)
npm run db:up        # start PostgreSQL in Docker
npm run db:migrate   # create all tables
```

### 5. Create the first administrator (once only)

```powershell
npm run auth:bootstrap
```

It asks for a name, email and a 12–128 character password (typed twice, hidden). It runs only in an interactive terminal, and it refuses to run if an administrator already exists. Never put credentials on the command line or in a script.

### 6. Start the app

```powershell
npm run dev
```

Open <http://localhost:3000> and sign in. Use exactly the address in `BETTER_AUTH_URL`, because `127.0.0.1` is not the same as `localhost` for cookies.

### 7. Add the real users

Go to **Settings → Manage user accounts** (`/settings/users`). Create each account, set its role (Employee, Manager or Department Head), then add people to teams under **Settings → Manage teams**. Send each initial password privately and ask the person to change it at first sign-in (`/settings/password`).

---

## Everyday use

```powershell
# 1. Make sure Docker Desktop is running (the database lives inside it)
npm run db:up      # safe to run even if the database is already up
npm run dev        # development server with hot reload → http://localhost:3000
```

The database container has `restart: unless-stopped`, so it comes back by itself whenever Docker Desktop starts. **Docker Desktop itself does not start automatically** unless you enable _Settings → General → Start Docker Desktop when you sign in_.

To run the faster, precompiled version, which is better for demos and normal use:

```powershell
npm run build
npm run start      # stop `npm run dev` first. Both use port 3000.
```

After code changes, stop the server, rebuild and start again.

To stop the database (your data is kept):

```powershell
npm run db:stop
```

---

## Troubleshooting

| Symptom                                                                                                                       | Cause and fix                                                                                                                                                                                                                        |
| ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Login page says "Sign-in service is unavailable"**, pages fail to load, or `/api/health` returns `{"status":"unavailable"}` | **The database is not running.** Almost always this means Docker Desktop is closed. Start Docker Desktop, run `npm run db:up`, then refresh the page. No server restart is needed. `npm run test:db` gives a full check.             |
| `docker` errors with _"failed to connect to the docker API … dockerDesktopLinuxEngine"_                                       | Docker Desktop is not running. Start it and wait for "Engine running".                                                                                                                                                               |
| **"Unable to sign in. Check your credentials…"**                                                                              | The database is fine. The email or password is wrong, or the account is disabled. An administrator can reset the password under **Settings → Manage user accounts**. Login is limited to 10 attempts per minute per IP address.      |
| Lost the only administrator password                                                                                          | `auth:bootstrap` will **not** create a second admin. Another admin can reset it. If there is none, ask a developer to reset the hash directly in the database. Never delete the Docker volume to "start over" if it holds real data. |
| Port 55438 already in use                                                                                                     | Change `POSTGRES_PORT` **and** the port inside `DATABASE_URL` in `.env`, then `npm run db:up`.                                                                                                                                       |
| Database login fails after changing the password in `.env`                                                                    | The password is applied only when the volume is first created. Change it inside Postgres deliberately (`ALTER USER … PASSWORD …`). **Do not** delete the volume.                                                                     |
| Signed in but immediately sent back to `/login`                                                                               | You opened a different address from `BETTER_AUTH_URL`, e.g. `127.0.0.1` instead of `localhost`.                                                                                                                                      |
| `prisma migrate` reports a checksum mismatch on Windows                                                                       | Migration files must keep LF line endings (enforced by `.gitattributes`). Re-checkout them with `git checkout -- prisma/migrations`.                                                                                                 |
| Dev server keeps recompiling or reloading                                                                                     | `npm run dev` deliberately uses Webpack (`--webpack`) because Turbopack was unstable on this Windows setup. Do not remove the flag. A short compile the first time a page opens is normal.                                           |
| Types for the database are missing / `@/generated/prisma` not found                                                           | Run `npm run db:generate`.                                                                                                                                                                                                           |

---

## Command reference

| Command                                       | What it does                                                                      | Needs DB? |
| --------------------------------------------- | --------------------------------------------------------------------------------- | --------- |
| `npm run dev`                                 | Development server with hot reload on port 3000                                   | Yes       |
| `npm run build` / `npm start`                 | Production build / run it                                                         | Run: yes  |
| `npm run db:up`                               | Start PostgreSQL (Docker) and wait until healthy                                  | –         |
| `npm run db:stop`                             | Stop PostgreSQL, keeping data                                                     | –         |
| `npm run db:migrate`                          | Apply any new database migrations                                                 | Yes       |
| `npm run db:generate`                         | Regenerate the Prisma client after schema changes                                 | No        |
| `npm run auth:bootstrap`                      | Create the very first administrator (interactive, one-time)                       | Yes       |
| `npm run notifications:remind`                | Create due-soon / overdue reminders for today (meant to run daily)                | Yes       |
| `npm run test`                                | Unit tests                                                                        | No        |
| `npm run test:auth`                           | Integration tests against a temporary database                                    | Yes       |
| `npm run test:e2e`                            | Browser tests (needs `npm run build` and `npx playwright install chromium` first) | Yes       |
| `npm run test:db`                             | End-to-end database/health check                                                  | Yes       |
| `npm run lint` / `typecheck` / `format:check` | Code quality checks                                                               | No        |

---

## Project layout

```text
src/app/(workspace)/   Signed-in pages: Home, My Work, Projects, Team, Reports, Notifications, Settings
src/app/login/         Public sign-in page
src/app/api/           HTTP APIs: auth, health, projects/tasks, my-work, work-sessions, reports, notifications, users, teams
src/components/        Page-level React components (task detail, forms, admin screens …)
src/components/layout/ App shell: sidebar, mobile drawer, header
src/components/ui/     Small reusable UI primitives (button, card, input …)
src/lib/               All business logic and rules. Start reading here.
src/generated/         Prisma client, generated, git-ignored. Do not edit.
prisma/schema.prisma   Database schema
prisma/migrations/     13 versioned SQL migrations. Never edit an applied one.
scripts/               Admin bootstrap, reminder job, test runners, DB check
tests/unit/            Fast tests of pure rules and validation
tests/integration/     Tests against a real temporary PostgreSQL database
tests/e2e/             Playwright browser + accessibility tests
docs/                  User guide, upgrade history, per-milestone design notes
compose.yaml           Docker definition for the local PostgreSQL
```

**How `src/lib` is organised:** each feature has a group of files named by role:

- `*-rules.ts`: pure business rules (who may do what, state transitions). No database access.
- `*-validation.ts`: Zod schemas for request input.
- `*-data.ts` or the plain feature file (e.g. `tasks.ts`, `assignments.ts`): database reads and writes, run in transactions.
- `authorization.ts`, `auth*.ts`, `roles.ts`: sessions, roles and permission checks.
- `project-rules.ts`: also holds the organisation time zone (`Asia/Kolkata`).

A typical request goes: `src/app/api/.../route.ts` → validate with `*-validation.ts` → check permissions → call the feature module in `src/lib` → Prisma.

---

## Core concepts

### Roles

| Role                | Can do                                                                                              |
| ------------------- | --------------------------------------------------------------------------------------------------- |
| **Employee**        | Accept/reject assignments, do the work, track time, report blockers, submit for review, comment     |
| **Manager**         | Everything an Employee can do, plus create projects and fully manage the projects they manage       |
| **Department Head** | Read-only view of all department projects and reports. Can create projects and transfer management. |
| **Administrator**   | Manage user accounts, roles and teams. **No automatic access to project work.**                     |

Access to a project comes only from being a project member. Team membership alone does not grant it.

### Work flow of a task

```text
Manager creates task → assigns it ─► Employee accepts ─► Start Work ─► (timer, progress notes, blockers)
                                                                     └► Submit for Review ─► Reviewer
                                                                           ├─ Approve → Completed
                                                                           └─ Request Changes → back to Employee
```

**Whose Court?** Every task shows who must act next: the Manager (unassigned or rejected), the assignee (pending acceptance or doing the work), the reviewer (in review) or the blocker's resolver (blocked). **My Work** lists everything where you are that person.

### Other rules worth knowing

- Dates are calendar dates in **Asia/Kolkata (IST)**. Timestamps are stored in UTC and shown in IST.
- Nothing is deleted. Tasks are cancelled with a reason, and every change is recorded in an activity history.
- Each person can have only one running or paused timer across all tasks.

The full rules are in the [User guide](docs/user-guide.md).

### Deadline reminders

`npm run notifications:remind` creates "due soon" and "overdue" notifications. It is safe to run repeatedly. **Nothing runs it automatically yet.** In production, schedule it once a day shortly after midnight IST. Examples: cron `5 0 * * *` with `TZ=Asia/Kolkata`, or a Windows Task Scheduler daily task.

---

## Testing

Run these before every commit:

```powershell
npm run lint
npm run typecheck
npm run format:check
npm run test
npm run test:auth          # needs the database running
```

Before a release, also run:

```powershell
npm run build
npx playwright install chromium   # first time only
npm run test:e2e
npm run test:db
```

- Integration and browser tests create a **separate temporary database** (`ihcl_ss_m02_test_*`) and drop it afterwards. They never touch your real data. If a test run is killed halfway, a leftover test database may need dropping by hand.
- Browser tests need ports 3100 and 3101 free. One desktop test is skipped on purpose because it covers the mobile-only menu.
- **Never point the tests at a production database.** The scripts refuse remote hosts.

---

## Database and migrations

- The schema is in `prisma/schema.prisma`. To change it, edit the schema, run `npx prisma migrate dev --name short_description`, and commit the new folder under `prisma/migrations/`.
- **Never edit or delete a migration that has already been applied.** Add a new one instead.
- To upgrade an existing installation: `npm run db:migrate`, then `npm run db:generate`, then restart. Never reset the database to upgrade. Older per-milestone upgrade notes are in [docs/upgrade-history.md](docs/upgrade-history.md).
- The data lives in a Docker named volume (`ihcl-ss-control-tower_postgres_data`), outside the project folder. Copying the folder does **not** copy the data. Use `pg_dump` for backups.
- Passwords are stored only as Better Auth hashes.

---

## Security

- **Secrets:** `.env` is git-ignored. Keep `.env.example` free of real values. In production, supply secrets through a proper secret store.
- **Sign-up is disabled.** Only administrators create accounts. There is no public "forgot password" link. Administrators reset passwords after verifying identity, and this signs the user out everywhere.
- **Sessions** are stored in the database and last 7 days. Disabling a user or resetting their password revokes their sessions immediately.
- **Login rate limit:** 10 attempts per minute per IP address.
- **Emergency access removal:** an administrator can instantly disable an account even if the person still has open work. Their responsibilities are handed back to the project manager. See the User guide.
- Over plain HTTP, cookies are non-Secure, which is fine for localhost only. A production `BETTER_AUTH_URL` **must** be HTTPS. The app refuses remote HTTP addresses and weak or placeholder secrets.
- Password-only login is **not** a claim of corporate approval. Production must follow IHCL IT policy on SSO/MFA, hosting and credential delivery.

---

## Deploying to production (not done yet)

This is milestone **M15**, which has not been started. Checklist for whoever takes it on:

1. Agree hosting and an authentication policy (SSO/MFA?) with IHCL IT.
2. Provide a managed or backed-up PostgreSQL instance, and set `DATABASE_URL` from a secret store.
3. Set `BETTER_AUTH_URL` to the final **HTTPS** address and generate a new `BETTER_AUTH_SECRET`. Never reuse the local one.
4. Put the app behind a reverse proxy that terminates HTTPS, **overwrites** the `X-Real-IP` header (used for rate limiting) and blocks direct access to the app port.
5. Deploy with `npm ci`, `npm run build`, `npm run db:migrate`, `npm start`, then run `npm run auth:bootstrap` once in an interactive session.
6. Schedule `npm run notifications:remind` daily (see [Deadline reminders](#deadline-reminders)).
7. Set up database backups and test a restore.

---

## Known limitations

- Single department and single time zone (IST). Pickers list all active users, which suits a small team.
- No file uploads, rich text, comment editing or deleting, exports, or email notifications.
- Completed or cancelled **projects** cannot be reopened. Completed **tasks** can be reopened by their Manager.
- Time corrections can only reduce recorded time. They cannot add hours that weren't recorded.
- Browser testing covers Chromium (desktop and mobile emulation) only. There are no real-device or Safari/Firefox certifications.

## Further documentation

- [docs/user-guide.md](docs/user-guide.md): the detailed behaviour of every feature (accounts, teams, projects, tasks, assignments, reviews, timers, blockers, comments, My Work, reports, notifications).
- [docs/upgrade-history.md](docs/upgrade-history.md): upgrade notes for existing installations.
- `docs/milestone-01.md` … `docs/milestone-13.md`: design decisions and verification notes for each milestone.
- `git log`: one commit per milestone, with detailed messages.
