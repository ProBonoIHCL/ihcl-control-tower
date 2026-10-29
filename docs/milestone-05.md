# Milestone 05 — Task creation and management

Started from committed M04 (`a2e8371`) with a clean working tree. Existing README, M01–M04 notes, installed Next.js route guide, Prisma models, authorization, services and reusable components were reviewed. Baseline lint, TypeScript, 20 unit tests and 50 PostgreSQL tests passed. No dependencies or authentication systems were added.

## Functionality and routes

Project details now include Tasks: task/subtask rows, title/description search, status/priority/milestone filters, due-date or priority sorting, 25-record pages, useful empty states and an authorized creation form. Each milestone links to its filtered task view. The project page links to task details and task details link back to project, milestone and parent.

`/projects/[id]/tasks/[taskId]` shows title, description, priority, optional due date and estimate, status, creator, creation time, milestone, direct subtasks and paginated task history. Managers can edit, create one-level subtasks and cancel with a reason. Existing Input, Select, Badge, Button, form field, error handling and mutation feedback patterns are reused. No design system, assignment controls, execution state, percentage progress, timers or fabricated dashboard data were introduced.

Route Handlers at `/api/projects/[id]/tasks` and `/api/projects/[id]/tasks/[taskId]` provide current-session authorized reads and origin/JSON-checked writes. `tasks.ts` uses M04's shared `authorizeProject` boundary and explicit Manager eligibility. Project members and Department Heads have read-only access. Administrator identity authority grants no automatic project/task access. Missing/inaccessible project and task URLs return generic not-found responses; disabled sessions remain denied.

## Database and invariants

Additive migration `20261029064500_tasks` adds Task, TaskPriority (Low/Medium/High/Critical), TaskStatus (Open/Cancelled), and task references/actions in the existing AdminActivity mechanism. Task uses stable IDs, project/optional milestone/optional parent references, creator, timestamps, calendar `DATE` due dates and nullable `DECIMAL(7,2)` estimated hours. Existing account/team/project/milestone records are preserved; no reset or application seed is used.

Composite foreign keys `(milestoneId, projectId)` and `(parentTaskId, projectId)` reference unique `(id, projectId)` pairs. They enforce same-project integrity even at the SQL boundary. Restrictive foreign keys retain attributed history. Indexes support project/status/deadline, priority, milestone, parent and task-history queries. SQL checks also reject self-parenting, blank/oversized titles, nonpositive/out-of-policy estimates and cancellation without a reason. Service validation rejects invalid dates, estimates, priorities and protected/injected fields.

Parent and project links are immutable through the application. Creation permits only root parents that are Open. Since parents cannot later be reassigned, nested children, cycles and reparenting are excluded without a hierarchy engine. Subtasks initially inherit the parent's milestone if no choice is supplied; an explicit same-project selection or null overrides it. The UI preselects the parent's milestone. Future milestone changes are independent and never cascade.

Cancelled tasks are permanently read-only in M05. A parent cannot be cancelled until its Open subtasks have each been explicitly cancelled. No operation deletes tasks or silently cancels children. Cancelled work is not counted as delivered work.

## Closure, concurrency and history

Open tasks block both completion and cancellation of their milestone/project. Required milestones must still be Completed before project completion. A task cannot be attached to a closed milestone or changed inside it; while its project remains open, explicitly saving that milestone as Planned/In Progress through M04 makes it eligible for task planning again. Closed projects cannot be reopened. Since task completion is intentionally absent until M07, open planned work can prevent project completion until that later workflow exists.

Every task mutation shares M04's advisory transaction lock with role changes, membership changes, project/milestone closure and manager transfers. Task commands check the expected project revision, and successful changes increment it. Concurrent conflicting edits or task-creation/closure races cannot both commit based on stale state. Failed commands roll back their task and activity changes together. No additional permission or audit engine is introduced.

Task created, subtask created, task updated and task cancelled actions extend AdminActivity. A single update event records previous/new values for all changed fields, including title, description, priority, deadline, estimate and milestone; no-op saves do not add duplicate activity. Cancellation records the reason. Events retain authenticated actor, timestamp and task/project references. Project history includes task events; the administrator history remains limited to non-operational events.

## Validation and limits

Titles allow 1–160 trimmed characters, descriptions 5,000, and cancellation reasons 1–1,000. Optional estimates accept 0.01–10,000 hours in hundredths. Actual work time is not recorded. Due dates reuse M04's calendar validator and organization timezone; only Open dated tasks become overdue after midnight IST following their due date.

Task lists and history are paginated; a parent detail loads its direct subtasks for the department-sized MVP. Milestone selectors load the project's milestones. The shared project revision deliberately serializes changes broadly, so an unrelated change within the same project may require refresh/retry. No assignment, acknowledgement, owner/reviewer, execution, completion, submission, comments, timers, blockers, notifications or analytics are implemented. Browser coverage uses Chromium desktop/mobile emulation.

The PostgreSQL runner still uses a disposable database and leaves application data intact. Integration file ordering is deterministic because the original administrator-bootstrap suite must run before later suites provision their independent administrator fixtures. This fixes a cached test-order dependency without changing authentication behavior.

## Verification

Verified on 29 October 2026: 23 unit tests, all 65 real-PostgreSQL integration tests and 25 desktop/mobile browser tests pass. One desktop run of the mobile-only drawer test is intentionally skipped. Lint, TypeScript, formatting and the production build pass. All five migrations apply to a fresh disposable database, and the local schema comparison reports no drift. Live SQL and real HTTP health checks return the expected 200/503 results. The local development server is restarted with the regenerated Prisma client.

The new browser journey creates a milestone-linked task and subtask, edits priority/deadline/estimate, opens details, filters and sorts tasks, checks blocked milestone/project completion, verifies read-only Employee access and unrelated-Manager denial, and performs explicit child-first cancellation. Both views pass automated accessibility and overflow checks; task/project screenshots are reviewed. Full-page accessibility checking also found a pre-existing milestone reorder label mismatch; visible Up/Down text now matches the existing accessible names, preserving the original M04 navigation tests.

PostgreSQL tests cover creation/editing, stable identity and immutable links, nested/self/cross-project rejection, SQL foreign-key/check constraints, estimates/dates/priorities, membership and transfer changes using existing cookies, Head/Admin restrictions, cancellations, retained history, no-op activity suppression, task search/filter/sort/pagination, project/milestone closure rules, closed-milestone reopening policy, disabled sessions, origin checks, conflicting edits and concurrent creation versus closure. Existing M01–M04 tests remain included. Test data exists only in disposable databases, which the runners remove afterward.

The full suite was rerun before the approved local M05 commit. All results above passed again, including cross-project reference rejection, one-level hierarchy and cancellation rules, project/milestone closure guards, stale-write conflicts and current-session project authorization. All five applied migration checksums match the repository, with no schema drift. Only M05 source, migration, tests and documentation are included; environment files, credentials, generated artifacts and database/test records are excluded.

M05 is committed locally after final verification. No remote or push is created. M06 has not begun.
