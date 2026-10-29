# Milestone 04 — Projects and milestones

Started from committed M03 (`dace4f6`) with a clean working tree. Baseline lint, TypeScript, all 16 unit tests and all 29 real-PostgreSQL tests passed before implementation. Existing conventions and installed Next.js route/authentication guides were reviewed. No dependency upgrades or new packages were needed.

## Delivered

- Real, persistent project creation and contextual editing: name, description, active eligible Manager, optional start date, target completion date, status, creator and timestamps.
- Searchable, status-filtered, paginated `/projects` list and responsive `/projects/[id]` detail page with members, milestones, actions and paginated history. Useful empty, loading, pending, validation, conflict and error states use the existing components.
- Explicit project memberships, independent of teams. Composite uniqueness prevents duplicates. Removal sets `removedAt` and retains historical identity; re-adding restores the same membership. Incoming Managers become members automatically, and current Managers cannot be removed.
- Manager transfers by the designated Manager or a Department Head, validated against current active Manager eligibility. Old Managers remain ordinary members. Current sessions use the new assignment on subsequent requests.
- Milestones with name, description, calendar target, status, text Definition of Done, required/optional flag, cancellation reason and explicit ordering. New milestones default to required. Up/down controls persist ordering.

## Data and authorization

Migration `20261029060425_projects_milestones` adds `Project`, `ProjectMembership`, `Milestone`, two small status enums, and operational actions/project/milestone references to the existing `AdminActivity` model. User relations, restrictive foreign keys, membership uniqueness and relevant manager/status, member, milestone-order and project-history indexes preserve stable attribution. The migration adds no seed data and preserves M01–M03 records.

`projects.ts` centralizes current-session authorization, project visibility and transactional mutations. `project-rules.ts` contains readable shared eligibility/display/date decisions, and Zod schemas validate strict request shapes. APIs reuse the existing origin/JSON checks and no-store responses. All mutations derive their actor from the authenticated session. Inaccessible project URLs/APIs return the same generic not-found response; disabled or unauthenticated sessions are denied.

- Managers create projects under their own management and edit only projects they currently manage. Other current memberships grant read-only access.
- Department Heads can view all projects, create under an eligible Manager and transfer management; they cannot generally edit projects or memberships.
- Administrators have identity/team administration only. They can view a project if explicitly made a member but gain no project mutation rights.
- Employees can view their current project memberships and cannot create projects.

The existing M02/M03 advisory transaction lock also serializes project changes with account disable/role changes. Every mutation checks an expected project version, preventing stale edits and simultaneous conflicting transfers. Open-project Managers must transfer their projects before being disabled or assigned another primary role. A role change cannot leave an open project with an ineligible Manager. This deliberately small shared lock is suitable for the current single department.

## Lifecycle and time policy

Planned, Active and On Hold may transition among themselves or close as Completed/Cancelled. Closed projects remain read-only and visible according to membership/Head access; no reopen or deletion endpoint exists. Every required milestone must be Completed before project completion. Optional unfinished milestones stay unchanged. A cancelled required milestone blocks completion; it must be explicitly restored/completed or made optional while the project is open. Cancellation never counts as successful delivery. Open milestones must each be completed or explicitly cancelled with a reason before cancelling their project. No cascade silently closes milestones.

Targets use PostgreSQL `DATE`. Activity timestamps use UTC storage and IST display. The organization timezone is the single `Asia/Kolkata` constant in `project-rules.ts`. An open record becomes overdue only after its target local calendar date ends. Unit tests exercise the 18:30 UTC / midnight IST boundary, impossible dates and reversed start/target dates.

## Activity and limits

The existing activity model records project creation/detail/status changes, old/new Managers, membership additions/removals, milestone creation/edits/completion/cancellation and reorder events in the same transaction as their changes. Before/after details preserve changes, names and cancellation reasons; actor and entity references remain stable. Project history follows project authorization. The existing administrator history excludes operational project events, so account administration cannot bypass project privacy.

Project lists and history are paginated at 25 rows; milestones and eligible-user selectors load the small department's current records. Completed/cancelled projects cannot be reopened. Browser verification uses Chromium desktop and mobile emulation, not a physical-device certification. No tasks, sprints, reporting, project progress percentages, notifications or future-M05 features were added.

## Verification

Verified on 29 October 2026: 20 unit tests, 50 real-PostgreSQL integration tests and 23 browser tests pass. One desktop run of the mobile-only drawer test is intentionally skipped. Lint, TypeScript, formatting and the production build pass. All four migrations apply to a fresh disposable database; the local database reports current migrations and no schema drift. Real SQL and HTTP health checks pass with the expected 200/503 behavior.

Coverage includes project creation and scoped edits, Head read/transfer authority, denied Employee/Admin creation, member access/removal using existing cookies, no inherited team access, duplicate membership, protected manager membership, invalid/inactive incoming Managers, conflicting transfers, transfer-vs-account-disable concurrency, role-change/deactivation guards for open-project Managers, milestones and reordering, required/cancelled closure rules, stale revisions, disabled-user denial and privacy. A fresh Prisma connection verifies persistent project/milestone/membership records and date round trips. Browser journeys exercise the full workflow, existing login/account/team flows, accessibility and viewport overflow on desktop and mobile. Project screenshots are visually reviewed. Disposable test databases are removed by the runners; the application database is never seeded by tests.

The full verification suite was rerun before the approved local M04 commit. All results above passed again, including project-scoped authorization, existing-session membership/manager changes, direct-request closed-project protections and required-milestone completion rules. All four applied migration checksums match the repository, with no schema drift. Only M04 source, migration, tests and documentation are included; secrets, environment files, generated artifacts and database/test records are excluded.

M04 is committed locally after final verification. No remote or push is created. M05 has not begun.
