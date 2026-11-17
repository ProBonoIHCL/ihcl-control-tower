# IHCL S&S Control Tower

Milestone 12 adds scoped Manager and Department Head dashboards with delivery, management actions, workload and weekly recorded time. My Work retains personal actions, plans and timers. There are no default/demo accounts or seeded operational records in the application database.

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

Existing M02 installations: keep your database and `.env`, run `npm run db:migrate`, then restart `npm run dev`. Existing ordinary accounts become Employees; existing Better Auth administrators remain Administrators. Do not bootstrap another administrator or reset the database to upgrade.

Existing M03 installations: keep your database and `.env`, run `npm run db:migrate` and `npm run db:generate`, then restart `npm run dev`. The additive M04 migration preserves accounts, teams and history. No project or milestone records are seeded.

Existing M04 installations: keep your database and `.env`, run `npm run db:migrate` and `npm run db:generate`, then restart `npm run dev`. The additive M05 migration preserves all existing records and adds no seed tasks. No database reset is needed.

Existing M05 installations: keep your database and `.env`, run `npm run db:migrate` and `npm run db:generate`, then restart `npm run dev`. The additive M06 migration leaves existing tasks Unassigned, preserves all previous records and creates no seed assignments.

Existing M06 installations: keep your database and `.env`, run `npm run db:migrate` and `npm run db:generate`, then restart `npm run dev`. The additive M07 migration preserves current assignments and adds lifecycle/submission storage. No database reset or seed is needed.

Existing M07 installations: keep your database and `.env`, run `npm run db:migrate` and `npm run db:generate`, then restart `npm run dev`. M08 adds work sessions, intervals and correction history without changing existing tasks or assignments. No database reset or seed is needed.

Existing M08 installations: stop the application server, keep your database and `.env`, run `npm run db:migrate` and `npm run db:generate`, then rebuild/restart the production preview (or restart development). M09 adds blocker storage without updating existing operational records. Never reset the database to upgrade.

Existing M09 installations: stop the application server, keep your database and `.env`, run `npm run db:migrate` and `npm run db:generate`, then rebuild/restart the production preview (or restart development). M10 adds comments and a nullable activity reference without rewriting existing history. No reset or seed is needed.

Existing M10 installations: stop the application server, keep your database and `.env`, run `npm run db:migrate` and `npm run db:generate`, then rebuild/restart. M11 adds personal planned dates and retains cleared revisions to reject delayed requests. It has two additive migrations (12 total); existing workflow/history data is preserved. Do not reset or seed the database.

Existing M11 installations: stop the application server, rebuild and restart for M12. There are no new dependencies, schema changes, migrations or seed records. The same 12 migrations remain current.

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

Use this precompiled mode when testing a completed milestone or doing ordinary work in the app. Stop `npm run dev` before starting it on the same port. Unlike development mode, it has no on-demand route compilation or hot-reload client. After application code changes, stop the server, rebuild and restart to see the changes. Use `npm run dev` while actively editing code; its first visit to a route may compile that route and be slower.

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
prisma/                   Versioned M01–M11 database migrations (12 total)
scripts/                  Interactive bootstrap and isolated test runners
tests/unit/               Validation and health-route tests
tests/integration/        Real PostgreSQL authentication and account tests
tests/e2e/                Browser and accessibility tests
docs/                     Milestone scope and implementation notes
```

The small existing UI component set now includes an Input, shared password field and Radix account menu. The `components.json` configuration supports future shadcn additions. There are no placeholder business modules.

## Database and Git

Prisma 7 uses `prisma.config.ts`, the `prisma-client` generator and the PostgreSQL driver adapter. M02 adds Better Auth's identity/session models; M03 adds teams and primary roles; M04 adds projects/milestones; M05 adds Task; M06 adds assignment fields; M07 adds execution states and TaskSubmission; M08 adds WorkSession, WorkInterval and TimeCorrection; M09 adds TaskBlocker; M10 adds TaskComment linked to the existing activity table; M11 adds private TaskPlan dates and revisions. Passwords remain library-managed hashes. No application seed records are added. Never edit an already applied migration; add a subsequent migration.

`.env`, generated Prisma code, dependency folders, builds and test artifacts are ignored. Docker stores data in a project-specific named volume outside the repository. Keep `.env.example` secret-free. Milestones are reviewed and committed locally. No remote repository is configured.

## Account administration and recovery

Sign in as the bootstrapped administrator, then open **Settings → Manage user accounts** (`/settings/users`). Create normal `user` accounts with a name, email and unique initial 12–128 character password. Share credentials only through your organization's approved private channel, separately from public messages or shared documents. Ask the recipient to change the password at first sign-in. The form clears the password after a successful operation; the application never logs or returns the password. These administrator-set credentials remain valid until changed; this is not an expiring invitation service.

For recovery, verify the person's identity using your company's approved process, select **Reset password**, set a new unique password and deliver it privately. This is an authenticated administrator-controlled reset, not a public recovery link. Every existing session is revoked in the same database transaction. The recipient should change the replacement password after signing in. Disabling a user also revokes all sessions; reactivating permits a new sign-in without reviving old sessions. The last active administrator and the signed-in administrator's own account cannot be disabled.

Signed-in users can change their own password at `/settings/password`; the current password is required and other sessions are revoked. The account menu shows the real user's details and supports sign-out.

## Local and production security

- Better Auth 1.7.14 handles hashing, database sessions, cookie signing and its normal origin/CSRF protections. Application mutation APIs additionally require the configured origin and JSON requests. Sessions expire after seven days, with normal library refresh behavior; cookie caching is disabled so revocation is checked against PostgreSQL.
- Public signup is disabled. Only sign-in, sign-out, session retrieval and password change are mounted on the auth HTTP handler. Admin operations use separately authorized application APIs. Impersonation, deletion, public recovery and the raw Better Auth role endpoint are not exposed. Better Auth still uses only `admin` and `user` identity capabilities; operational roles are managed through the administrator-only application workflow described below.
- Session cookies are HttpOnly and SameSite=Lax. Local localhost HTTP uses non-Secure cookies; configure an HTTPS `BETTER_AUTH_URL` for deployment to enable Secure cookies. Remote HTTP origins, placeholder secrets and weak secrets are rejected. Supply production secrets through the deployment's private secret store.
- Login allows ten attempts per minute per connecting IP, stored in PostgreSQL and enabled locally as well as in production. Deploy behind a trusted proxy that overwrites `X-Real-IP`, blocks direct origin access and terminates HTTPS. Client-supplied IP headers must not be trusted by the deployment. Rate limiting is a basic abuse control, not a substitute for corporate access policy.
- Private responses disable caching. Sign-out navigates out of the private application, and restored browser pages revalidate. APIs independently check database-backed sessions and privileges.
- Production deployment must comply with IHCL's IT authentication, MFA/SSO, hosting, credential-delivery and recovery policies. Password-only local authentication is not a claim of corporate production approval. SSO and MFA integration are outside M02.

## Teams, primary roles and directories

Open **Settings → Manage teams** (`/settings/teams`) to create, edit, deactivate or reactivate teams and add/remove members. A person can belong to multiple teams. Deactivation retains the team's ID, existing memberships and activity references. Names are unique after whitespace/case normalization and remain reserved for inactive teams; reuse or reactivate the existing team instead of creating a second identity for it.

**Settings → Manage user accounts** also shows roles and memberships, with role/team filters. New accounts start as Employees. Select a role and save it through the administrator-only workflow. The last active administrator cannot be demoted or disabled. Role changes apply on subsequent server requests, including requests using existing session cookies.

| Primary role    | Current account and directory access                                                             |
| --------------- | ------------------------------------------------------------------------------------------------ |
| Employee        | Own workspace, profile and memberships; read-only directory of their teams                       |
| Manager         | Employee capabilities; creates projects and manages only projects assigned to them as manager    |
| Department Head | Own workspace/profile and a department-wide read-only team directory; no identity administration |
| Administrator   | Existing Better Auth account/session administration plus role, team and membership management    |

The Administrator primary role is derived from Better Auth's existing `admin` capability. The operational-role column stores Employee, Manager or Department Head for non-administrators; it is not a second administrator flag. One role-update workflow changes the relevant fields atomically. Administrative capability does not grant project management or deliverable authority.

`/team` now shows the permitted directory, including retained inactive teams. Directory members expose names and role labels, not email addresses or account-recovery details; disabled members are omitted from non-administrator views. **My profile** (`/settings/profile`) shows your own name, email, role and memberships. Only administrators see management links. Central server-side authorization independently checks every privileged API using current database roles and account status.

**Administrative activity** (`/settings/activity`) is administrator-only and records team creation/edits/status changes, membership additions/removals and role changes. Each entry retains actor, affected entity and timestamp, with previous/new values for role/team changes. Records are written in the same transaction as the change. Times are displayed in IST. This is a small operational history, not a configurable audit platform.

## Projects and delivery milestones

Open `/projects` to search and filter projects you can access. Managers can create projects and become their initial project manager. Department Heads can create projects under any active user with the Manager role, view all departmental projects and transfer management. They cannot edit unrelated project details, memberships or milestones. Administrators have no automatic operational access; an explicitly assigned Administrator may view a project as a read-only member. Employees and Managers can view projects where they are current members. Team membership never implies project access.

Within `/projects/[id]`, the designated Manager can edit the project, manage members, transfer management, and create, edit, reorder, complete or cancel milestones. Transfers immediately change editing authority, add the incoming Manager to membership and retain the previous Manager as a read-only member. A Department Head may also transfer management. Removing a member revokes access on the next request while retaining their historical membership and attributed events. No directory view exposes account email addresses to project members.

Every open project (Planned, Active, On Hold) requires an active Manager. Normal account deactivation and role changes are blocked until their open projects have been transferred to another eligible Manager. The emergency-disable workflow below permits an Administrator to transfer open projects as part of urgent access revocation. Requests share the existing short administrative transaction lock; a project revision also rejects stale edits and conflicting transfers. Refresh after a conflict to use the latest records.

All three open statuses may transition to each other or close as Completed/Cancelled. Completed and Cancelled projects are permanently read-only in this milestone; reopening is not supported. Completing a project requires every **required** milestone to be Completed. An optional milestone may remain unfinished, and completion never updates milestone statuses implicitly. Cancelled milestones never count as delivered; a cancelled required milestone blocks completion until explicitly restored/completed or changed to optional with an attributed history entry. Project cancellation requires each open milestone to be explicitly completed or cancelled first. Milestone cancellation requires a reason. Managers may revise milestone statuses while the parent project remains open.

Targets and optional start dates are PostgreSQL calendar `DATE` values, not midnight deadlines. The single organization timezone is configured in `src/lib/project-rules.ts` as `Asia/Kolkata`; activity timestamps are stored as UTC and displayed in IST. A deadline becomes overdue only when that local calendar date has passed. Project and milestone changes retain actor, timestamp, entity references and relevant before/after values. Operational history is visible only through its authorized project; the administrative activity page continues to show only account/team events.

Project lists and history use 25-record pages. Member and Manager pickers are simple active-user lists appropriate for one small department. Browser tests use Chromium desktop/mobile emulation and disposable generated accounts; they never populate the application database. Dashboards, notifications and project analytics remain outside the implemented scope.

## Task planning and subtasks

Within an accessible project, use **Tasks → Create a task** to set title, description, priority, optional calendar due date, optional estimated hours and an optional milestone. Open a task to edit it, create a subtask or cancel it with a reason. Task routes are `/projects/[id]/tasks/[taskId]`; links return to the project, milestone or parent. Project task lists include roots and subtasks, with text/status/priority/milestone filters, earliest-due or highest-priority sorting, and 25-record pages. Undated tasks sort after dated tasks when sorting by due date. Milestones link to their filtered task list.

Only the currently designated project Manager may create, edit or cancel tasks. Current members and Department Heads may view; Administrators receive no automatic operational access. Permission and membership changes apply on subsequent server requests with existing sessions. Task writes share the project revision and existing transaction lock with project/milestone changes. A stale revision returns a conflict; refresh before retrying.

Subtasks have exactly one parent and cannot have children. Project and parent links cannot be changed after creation. A new subtask defaults to its parent's current milestone; an explicitly selected same-project milestone or **No milestone** overrides that default. Subsequent milestone edits are independent and never cascade to children. Composite foreign keys ensure milestone/parent/project consistency. Completed/Cancelled parents cannot receive new subtasks. Complete or cancel unfinished subtasks individually before cancelling their parent; cancellation retains the record and makes it read-only.

Tasks have **Open, In Progress, In Review, Changes Requested, Completed and Cancelled** states, separate from assignment status. All unfinished, non-cancelled tasks block completion/cancellation of their milestone and project; no closing action silently closes child work. Every non-cancelled task is required for its milestone in this MVP; there is no separate optional-task flag. Required project milestones must still be Completed. Cancelled tasks are not successfully delivered work. A parent cannot be approved until all its subtasks are Completed or Cancelled; completing children never automatically completes the parent.

Tasks cannot be created, edited, executed or reopened inside completed/cancelled milestones. While its project is open, a Manager may explicitly reopen a milestone by saving its status as Planned or In Progress in the existing milestone form; work is then allowed again. Completed/cancelled projects themselves remain read-only and cannot be reopened. Task cancellation cannot be undone. Completed tasks are read-only until explicitly reopened.

Titles are required (maximum 160 characters); descriptions allow 5,000 characters. Estimates are optional positive decimal hours, up to 10,000 with two decimal places, and remain separate from actual work time. Due dates follow the same `Asia/Kolkata` calendar policy as M04; unfinished tasks become overdue after their local due date ends. History records creation, subtask creation, changed fields, assignment/lifecycle events, progress and cancellation with reason. No-op detail saves add no duplicate activity. Tasks and task history are retained; no delete endpoint is exposed.

## Assignment and Whose Court?

Open a task's **Whose Court?** section to see its assignee/accountable owner, current action owner, assignment status, named reviewer, assigning Manager and timestamps. The designated project Manager can assign/reassign, change the reviewer, or return a rejected assignment to Unassigned. Every new assignment requires acceptance, including reassignment to a previous assignee. An Employee accepts or rejects their own Pending Acceptance assignment; rejection requires a reason. Acceptance confirms responsibility and does not start work.

| Assignment situation                             | Next action                            |
| ------------------------------------------------ | -------------------------------------- |
| Unassigned                                       | Current project Manager                |
| Pending Acceptance                               | Assigned employee                      |
| Accepted, Open / In Progress / Changes Requested | Assigned employee                      |
| In Review                                        | Current named reviewer                 |
| Rejected                                         | Current project Manager                |
| Accepted, reviewer unavailable                   | Current project Manager for resolution |
| Task completed                                   | Nobody                                 |
| Task cancelled                                   | Nobody                                 |

Accountable owner is derived from the current assignee and remains that person after rejection until the Manager reassigns or returns the assignment. Action ownership is derived from workflow state, never freely editable or separately stored. Parent/subtask assignments are independent. Task cancellation clears current assignment fields and preserves their previous values in history.

Assignees and reviewers must be active actual project members with the Employee or Manager primary role. Department Heads and Administrators retain their read-only operational separation. The reviewer defaults to the designated project Manager and must differ from the assignee; a Manager assigning themselves must select another eligible reviewer. Changing the reviewer preserves acknowledgement. A management transfer immediately changes derived Manager action ownership; an existing named reviewer remains unchanged while still eligible.

**My Work** (`/my-work`) groups your Pending Acceptance assignments, Ready to Start work, In Progress work, Changes Requested work and submissions Awaiting Review where you are the named reviewer. Rows show task/project, priority, due date, status and next action. Pending cards retain assigning Manager/date and accept/reject controls; other groups link to the relevant task actions. Each list uses 25-record pages. Project task rows use the same status/ownership rules. Assignment history uses the existing authorized task/project history with actor, time and before/after snapshots. API mutations require the current project revision; stale or duplicate actions cannot silently overwrite newer state.

Normal project-member removal and account deactivation are blocked while a person has unresolved assignment or reviewer responsibilities, including rejected assignments. Project Managers receive the affected task names when removing members; account Administrators receive a generic explanation to preserve project privacy. Role changes to Department Head or Administrator are also blocked until those responsibilities are resolved.

For urgent security revocation, an Administrator can expand **Emergency access removal** on another active account under `/settings/users`, provide a reason and use **Emergency disable account**. Sessions are revoked immediately on commit. If the disabled person is the assignee, unfinished work returns to Open/Unassigned and any pending review is withdrawn with history preserved. If only an accepted task's reviewer is disabled, the employee remains accountable and the lifecycle/submission stays intact; the current reviewer is cleared and next action moves to the project Manager for **Change reviewer**. Pending/rejected assignments with a disabled reviewer return to Unassigned. An explicit resolution message appears when no reviewer is selected; add another eligible Employee/Manager member if needed. The replacement reviewer may decide the still-active submission, whose original intended reviewer remains recorded separately from the actual decision actor.

If the disabled person manages open projects, select an active replacement Manager; transfer, responsibility resolution and disabling commit together. Provision a replacement Manager first if none exists. This narrow emergency transfer grants no general project-edit or review authority to Administrators. Own-account and last-active-Administrator protections remain enforced. Reactivation does not restore previous sessions or assignments. Historical attribution remains intact. Completed/cancelled work has no actionable responsibilities and retains its historical owner/reviewer references.

## Execute, submit and review

An accepted Open task displays **Ready to Start**. Its assignee selects **Start Work** to enter In Progress, posts immutable progress notes (1–3,000 characters) and uses **Submit for Review** with a required 1–5,000 character note and optional HTTP(S) deliverable URL (maximum 2,048 characters, no embedded credentials). Starting/resuming the lifecycle never implicitly starts a timer; use M08's separate timer controls below. Links open as untrusted external links without referrer/opener access; the application never fetches their content.

Only the active, eligible named reviewer can decide the latest active submission: **Approve** with an optional note marks Completed and records the actual completion timestamp; **Request Changes** requires a note and returns action to the assignee. The employee must **Resume After Changes** before further progress or resubmission. Every submission retains its own note, URL, author, original reviewer and server timestamp, plus its single decision, decision actor, feedback and decision time. Earlier versions remain in paginated submission history. Replaced reviewers lose decision authority on the next request. Self-review, skipped transitions, duplicate decisions and stale project revisions are denied server-side.

Reassigning In Progress, In Review or Changes Requested work requires an explicit reason. It returns the task to Open/Pending Acceptance, withdraws its pending submission from review and requires fresh acceptance and Start Work; prior progress, submissions and decisions remain intact. Reviewer-only replacement preserves execution and acknowledgement. The project Manager may **Reopen Completed Task** with a reason while the project/milestone permits editing. This clears only the current completion timestamp. If both original assignee and reviewer remain eligible, the accepted assignment remains; otherwise the task becomes Unassigned for fresh assignment/acknowledgement. Reopen a Completed parent before reopening its child. Cancelled parents/tasks cannot be reopened.

## Work timer and recorded time

Use **Start timer** on an accepted In Progress task, or its My Work card. Timer start never changes the lifecycle. Recording requires an active Employee/Manager assignee, current project membership, an eligible reviewer, an open milestone and a project that is not On Hold. Exactly one Running **or Paused** session is allowed per employee across all tasks. If another session owns the timer, open that task and stop it first; a paused timer still reserves the employee's session.

**Pause timer** closes the current active interval. **Resume timer** opens a new interval. **Stop timer** finalizes the session permanently; another day/period uses a new session. PostgreSQL clock timestamps, UTC storage and integer milliseconds govern active duration, excluding pauses without rounding each interval. The UI displays HH:MM:SS, including durations longer than 24 hours. Estimates remain separate. Browser closure, disconnection and sign-out do not pause/stop a server timer. Reconnect/focus refreshes authoritative state, with a snapshot read every 30 seconds while visible. Simultaneous browser events share an in-flight read. Display ticks never send requests; polling never refreshes the page or route. A successful timer mutation refreshes server-rendered history and action cards once.

Submission, reassignment, cancellation, reviewer-unavailability resolution and other transitions out of eligible execution automatically stop affected sessions in the same transaction, retaining the effective end time, authenticated actor and reason. On Hold stops timers and prevents further recording until released; M07 lifecycle state itself is unchanged by a timer. Existing project/milestone completion guards still reject closing unfinished tasks. Routine removal/deactivation remains blocked while responsibilities are unresolved; reassignment/cancellation closes the timer before removal is allowed. Emergency disabling atomically closes affected sessions and revokes access. Historical time survives reopening, role/membership changes and reauthentication.

Task **Work Sessions** shows employee, start/end/state, active duration, stop reason and correction evidence. Employees and ordinary project members see only their own time. The designated project Manager and Department Head can see all task time within their existing project visibility; unrelated Managers and Administrators receive no automatic access. Time activity history uses the same privacy rules. Personal My Work history and today's own total survive membership revocation, but restricted project/task names, links and operational correction/stop details are redacted.

For a forgotten timer, expand **Correct stopped time**. An eligible employee may correct their own stopped session in an accessible project; its designated Manager may also correct it. An open project/milestone and a reason are required. Enter the corrected HH:MM:SS duration. Corrections may reduce time or restore a previous reduction up to the original active duration; adding unrecorded hours is outside this MVP. Each correction appends actor/time/reason and previous/new duration. Original intervals and recorded duration are never overwritten. Corrections trim the latest active time first, retaining the earliest active milliseconds, so daily allocation stays traceable.

My Work shows the current timer, controls, personal history and **Today's recorded work time**. Today's total uses actual active-interval overlap with midnight-to-midnight in the configured `Asia/Kolkata` timezone, including sessions started yesterday. Corrections follow the trimming policy above. Totals are labeled server snapshots; they are not attendance, quotas or productivity ratings.

Local development uses `next dev --webpack`. Repeated rapid recompiles and browser reloads recurred with Turbopack on this Windows setup despite an isolated timer regression passing. Webpack is the supported development fallback; production still uses the existing `next build` / `next start` commands. Timer polling remains independent of route refreshes. A brief initial compilation of a newly opened route is expected; continuous idle recompilation is not.

## Blockers and waiting

On an accepted **In Progress** task, the assignee or designated project Manager can expand **Blockers → Report Blocker**, describe the dependency and choose an active Employee/Manager project member other than the assignee. Team membership alone does not grant project access. Department Heads remain read-only, and Administrators receive no operational authority. Only one blocker may be open per task; parent and subtask blockers are independent.

An open blocker adds a **Blocked** condition while retaining In Progress status, accountable assignee and reviewer. **Next action** becomes the named resolver. Reporting stops any Running or Paused session for that task atomically, preserving only actual active time. While blocked, recording, progress updates, submission, cancellation and task reassignment are rejected. Resolve the blocker explicitly before cancelling/reassigning; a Manager may explain that the dependency is being closed because the work is being withdrawn, rather than claiming it was fulfilled. Other tasks' timers are unaffected.

The resolver supplies a required **Resolution note**, either on the task or under **My Work → Waiting on Me**. Resolution returns action to the valid assignee and never starts a timer. The employee can explicitly **Start timer** again. **Waiting on Others** identifies the employee's blocked work; project task lists show a Blocked badge and filter. Task details retain paginated blocker history, with resolver changes and overrides in Task history.

Managers may change the resolver with a reason or resolve on their behalf with a resolution note and an override reason. Normal membership removal, account disabling and changes to read-only roles are blocked until unresolved resolver responsibilities are reassigned/resolved. Emergency disabling remains available: it retains the named resolver for history, marks that responsibility unavailable and routes the next management action to the project's current Manager. Reactivation does not restore a flagged resolver; the Manager must explicitly select an eligible resolver again. Subsequent requests also check current resolver role, account status and membership.

Existing assignment/reviewer resolution takes precedence. If emergency disabling withdraws the assignee, the task returns Open/Unassigned and its dependency remains visible for explicit Manager resolution before any reassignment. If the reviewer is unavailable, Manager action remains required. A management transfer immediately moves fallback ownership to the incoming Manager. Placing a project On Hold retains blockers and stops timers; existing blockers may be resolved/reassigned, but new blockers and recording wait until the hold is released. Unfinished tasks continue to prevent milestone/project completion or cancellation, and closed records remain read-only.

## Task comments and Activity

Open a task's **Activity** section to read its chronological timeline and post a plain-text comment of up to 3,000 characters. Current Employee/Manager project participants may comment on open work, including tasks that are blocked or whose project is On Hold. Closed tasks, milestones and projects remain read-only; their comments remain visible through existing project access. Department Heads retain read-only visibility. Administrators receive no automatic operational access and remain read-only if explicitly added as members.

Comments are append-only, retain their authenticated author and survive task reassignment. They do not change task status, project revision, assignee, reviewer, current-action owner, blockers or timers. If a response is lost, retry the unchanged draft: the browser retains its request key so the server returns the same saved comment. Editing, deletion, threads, uploads and rich text are not implemented.

Activity replaces the former task-history list and reuses the existing persisted events for planning, assignments, progress, reviews, blockers and time. Each comment has one linked event; the feed does not separately merge duplicate actions from the detail tables. Existing submission, blocker and work-session panels remain available for their detailed records. Work-time events preserve M08 privacy: ordinary participants see their own time events, while the designated Manager and Department Head see authorized project time. Other members' time is not exposed by filtering the timeline.

Entries use original server timestamps and a stable ID tie-breaker, displayed in `Asia/Kolkata`. Each page holds at most 25 entries. Use **All Activity**, **Comments**, **Status & Assignment** or **Work Sessions**, plus Previous/Next/Latest controls. Posting opens the latest All Activity page. **Refresh activity** fetches only the feed; there is no activity polling, messaging connection or full-page refresh. Filters and the current activity page are local to the open page and reset after a full reload.

## Employee workspace

My Work opens with **Needs my action**, using the existing backend Next action calculation for acknowledgement, ready/active work, changes, reviews, blockers and Manager resolution. Common actions run in place; reviews and complex explanations open the existing Task Details. The timer reuses persistent work sessions and never refreshes the page on ticks or polls.

Expand **My Active Tasks** to search/filter your accepted assignments, including In Review work. **Waiting on Others** identifies actual reviewers/resolvers. **Upcoming Deadlines** includes overdue, today and the next seven calendar days in Asia/Kolkata. Overview counts cover all current records and intentionally overlap; do not sum them. Today's time is actual recorded active-interval overlap, not planned effort or attendance.

Expand **Plan this task** on an assignment to choose a personal date or **Plan for today**. Move or clear it under **Change personal plan**. Today and other planned dates are private to you. Plans do not change deadlines, priority, workflow, responsibility or timers. Assignment changes and terminal work clear obsolete plans; reopening does not restore them. Earlier unfinished plans remain on their original date. Refresh/navigation updates shared workflow state; no continuous workspace polling is added.

## Management reports (M12)

Open **Reports** (`/reports`) as a Manager or Department Head. Managers see only projects where they are the current designated Manager and active project member. Department Heads see department-wide operational records, read-only. Employees and Administrators do not gain reporting authority; identity administration does not grant operational access.

The overview shows real project/task counts, actual management responsibilities, near-term project/milestone targets and project delivery. Work in a Manager's court is separate from other overdue work. The project scope supports search, status, Manager, overdue work and blocked work filters. Filters apply to all counts and lists, including workload. Click a metric, project count or employee assignment count for a paginated, identically scoped task list, then open the existing task details. Zero-count cards are informational. Use **Refresh reports** or revisit the page for a new snapshot; reports do not poll.

Open Tasks excludes Completed and Cancelled. Overdue means a nonterminal task due before today's organization calendar date. Pending Reviews requires a valid pending submission and eligible assignee/reviewer. Open Blockers counts unresolved blockers. Categories overlap. Task Completion is completed non-cancelled **leaf** tasks divided by all non-cancelled leaf tasks. Parents with subtasks are excluded even if their children are cancelled; no eligible leaves displays **No tasks**. Raw open/completed counts and workload counts include individual parent/subtask records and are distinct from that percentage.

Workload shows factual assignments, entered estimates and recorded time within the selected projects. Estimates are planned effort, not remaining effort or a performance score. Recorded time covers the current **Monday–Sunday week in Asia/Kolkata**, with its dates displayed. It clips actual active intervals to the week and server snapshot, excludes pauses and follows existing correction rules. Running time is an as-of snapshot. Current project members and historical contributors may appear; private My Work plans are never included. Lists show 25 records per page. No exports, rankings or analytics infrastructure are added.

## Notifications and deadline reminders (M13)

The bell in the header and **Notifications** in the sidebar show your unread count. The inbox (`/notifications`) lists your own notifications, newest first, 25 per page, with **All** and **Unread** views, **Mark as read/unread** and **Mark all as read**. **Open task** marks a notification read and opens the record; the destination re-checks your current access. Notifications are information only: reading one never accepts, starts, approves, resolves or reassigns anything.

Notifications are written in the same database transaction as the workflow change that causes them, keyed by that change's activity record, so a failed change creates none and a retried one cannot create duplicates. Recipients follow the existing responsibility rules: new or reassigned work → assignee; rejection → project Manager; submission → reviewer; changes requested and approval → assignee; blocker reported or resolver changed → named resolver; blocker resolved → assignee; emergency responsibility removal → the project's Manager; project transfer → incoming Manager. You are never notified about your own action. If you lose access to a project, its notifications stay in your inbox but show no details or links.

The unread count is rendered with each page and re-read after in-app actions, navigation and when the window regains focus. There is no polling or WebSocket.

### Deadline reminders

```
npm run notifications:remind
```

The command reads the current date in Asia/Kolkata and creates any missing reminders, then exits:

- **Due soon**: once, when a nonterminal task is due within the next two calendar days (including today).
- **Overdue**: once, after the due date. To avoid flooding inboxes on a first run, only deadlines missed within the last seven days are reminded.

The reminder goes to the task's current next-action owner (assignee, reviewer, blocker resolver or Manager). When someone other than the accepted assignee holds the next action, the assignee also gets a reminder that says who it is waiting on. Completed and cancelled tasks, and tasks in completed or cancelled projects, are skipped. Each reminder is unique per task, recipient, due date and type, so repeated or overlapping runs are safe, and moving a due date makes the new date eligible again.

**Reminders are not automatic yet.** Nothing runs the command until a scheduler is configured during deployment (M15). Schedule it once a day shortly after midnight Asia/Kolkata from the application directory with the production `.env`, for example cron `5 0 * * *` with `TZ=Asia/Kolkata`, or a Windows Task Scheduler daily task running `npm run notifications:remind`. It needs only database access: no browser, worker, queue or Redis.

See [M02 authentication notes](docs/milestone-02.md), [M03 implementation notes](docs/milestone-03.md), [M04 implementation notes](docs/milestone-04.md), [M05 implementation notes](docs/milestone-05.md), [M06 implementation notes](docs/milestone-06.md), [M07 implementation notes](docs/milestone-07.md), [M08 implementation notes](docs/milestone-08.md), [M09 implementation notes](docs/milestone-09.md), [M10 implementation notes](docs/milestone-10.md), [M11 implementation notes](docs/milestone-11.md), [M12 implementation notes](docs/milestone-12.md) and [M13 implementation notes](docs/milestone-13.md).
