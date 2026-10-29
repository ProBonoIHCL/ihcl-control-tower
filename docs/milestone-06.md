# Milestone 06 — Task assignment and Whose Court?

Started from committed M05 (`9126cc9fe86531e82c9ad472f94ca2c6495678a2`) with a clean working tree. Reviewed README, M01–M05 notes, installed Next.js guidance, Prisma, authentication, project/task authorization, history and existing UI. Baseline lint, TypeScript, 23 unit tests and 65 PostgreSQL tests passed. No dependencies, authentication system or permission framework were added.

## Functionality and ownership

The designated project Manager assigns/reassigns Open tasks, chooses a named reviewer, changes reviewers and returns rejected assignments to Unassigned. Only the current assignee can accept or reject Pending Acceptance; rejection requires a reason. Reassignment always requires fresh acknowledgement and clears the previous current acknowledgement/reason while preserving its complete historical snapshot. Old assignees cannot acknowledge superseded assignments. Acceptance never changes Task.status or implies work started.

AssignmentStatus is separate from TaskStatus: Unassigned, Pending Acceptance, Accepted and Rejected. Accountable owner derives from the current assignee, including after rejection until resolved. Current action owner derives from workflow: current project Manager for Unassigned/Rejected, current assignee for Pending Acceptance/Accepted, nobody for cancelled tasks. There are no redundant editable owner columns. Manager transfers change derived action ownership immediately. Parent and subtask assignments are independent; cancellation clears current assignment fields and retains their previous values in the cancellation event.

Assignees/reviewers must be active actual project members with Employee or Manager primary roles. Department Heads remain read-only; Administrator identity capability grants no automatic operational authority. The default reviewer is the project Manager. Self-review is prohibited, so a Manager self-assignment requires another eligible reviewer. Reviewer-only changes preserve acknowledgement. Management transfer does not silently change an existing eligible named reviewer.

## Database, history and concurrency

Additive migration `20261029074000_assignments` adds AssignmentStatus and nullable assignee/reviewer/assignedBy foreign keys, assigned/acknowledged timestamps and rejection reason to Task. Indexes support pending-assignment and reviewer-responsibility lookups. Existing tasks default to Unassigned. Restrictive user foreign keys preserve attribution. SQL checks enforce complete assignment-state records, nonempty rejection reasons, distinct assignee/reviewer and no actionable assignment on cancelled tasks. Existing five migrations are unchanged. No database reset or operational seed is used.

Six actions extend the existing AdminActivity mechanism: task assigned, assignment accepted/rejected, task reassigned, assignment returned to manager and reviewer changed. Events retain authenticated actor, task/project, time and complete before/after assignment snapshots, including names, IDs and timestamps. Normal no-op reviewer updates add no duplicate event. Operational history remains accessible only through authorized project/task reads.

All mutations use the existing shared advisory transaction lock and expected project version. Authorization and eligibility are re-read inside the transaction. Assignment state, event and revision commit together. Duplicate or conflicting requests fail rather than overwriting newer state. The same lock serializes membership, account/role changes, project/milestone closure, management transfers and cancellation. Scalar assignment writes keep each SQL update consistent with database checks.

## Account and membership policy

Normal project-membership removal and account disabling are blocked while the target has unresolved assignee or reviewer responsibilities, including rejected assignments. Project Managers see up to three affected task titles; Administrators receive a private generic explanation. Moving a responsible person into a read-only operational role is also blocked. Existing-session requests always use current account, role and project membership.

Administrator-only Emergency disable requires a reason, returns affected tasks to Unassigned and revokes every session using the existing Better Auth account-management transaction. Historical assignment snapshots remain intact. If the person manages open projects, the action requires an active replacement Manager, adds that Manager's project membership and transfers those projects in the same transaction. Provision an eligible replacement through existing account administration if none exists. This is a narrow emergency-security exception, not general Administrator project authority. Own-account and last-active-Administrator guards remain enforced. Reactivation permits a new sign-in but restores neither sessions nor assignments.

## UI and routes

Task details include Whose Court?, an emphasized Action Required By, assignment status, assignee/accountable owner, reviewer, assigning Manager and timestamps. Existing forms, loading states, controlled errors and responsive components are reused. Project task rows expose compact assignment/ownership details. Assigned employees have accept/reject actions; only the designated Manager sees assignment/reviewer controls.

`/my-work` is now a functional, paginated list of only the authenticated user's Pending Acceptance assignments, with task link, project, priority, due date, assigning Manager, date and acknowledgement controls. `/api/my-work` enforces the same current-user boundary. POST `/api/projects/[id]/tasks/[taskId]/assignment` handles strict validated workflow commands, current-session project authorization, origin/JSON checks and project-version conflicts. The account interface adds an explicit Emergency access removal form with reason and optional replacement Manager selection.

## Verification and limits

Unit tests cover derived ownership, operational eligibility and strict assignment validation. Real PostgreSQL tests cover assignment/reviewer eligibility, acceptance/rejection/reassignment, stale previous-assignee requests, duplicate submissions, self-review prevention, parent/subtask independence, cancellation, activity sequences, current-session authorization, membership/role/disabling guards, emergency resolution and management transfer, concurrency and My Work isolation. Existing M01–M05 suites remain included. The original bootstrap suite runs first because later suites independently provision administrator fixtures.

The browser journey follows Manager → Employee A → Rejection → Manager → Employee B → Acceptance, checking real Action Required By transitions and private My Work lists. It also verifies Administrator operational separation, emergency-disable controls and immediate denial of an existing disabled session. Chromium desktop/mobile emulation includes accessibility and overflow checks and screenshots. All fixtures exist only in isolated disposable databases, never the application database.

Final verification on 29 October 2026: lint, TypeScript, formatting and the production build pass; all 26 unit tests, 78 real-PostgreSQL integration tests and 27 browser tests pass. One desktop execution of the mobile-only drawer case is intentionally skipped. Desktop/mobile assignment and pending-work screenshots were reviewed; automated accessibility and overflow checks pass. Emergency last-administrator protection and failed emergency-transfer rollback are explicitly verified alongside existing security tests. All six migrations are applied with matching repository checksums and no schema drift. Live SQL and real HTTP 200/503 health checks pass. The restarted local development server returns health 200, redirects unauthenticated My Work pages and denies its API with 401.

The final repository audit finds only M06 source, migration, test and documentation changes. Private environment values, generated files, test artifacts and database records are excluded. The application database retains its one existing account and no operational fixtures; disposable test databases are removed by their runners. No remote exists.

The shared project revision deliberately allows an unrelated project change to require refresh/retry. Emergency disabling a project Manager needs an eligible replacement to preserve the active-manager invariant. This remains a small pending-assignment workspace: no work execution, completion, submissions, review decisions, timers, blockers, notifications or dashboards are added.

The complete verification suite was rerun before the approved local M06 commit. Ownership rules for all five task/assignment situations, superseded-assignee denial, active member/reviewer eligibility, membership-removal safeguards, emergency responsibility resolution and project-Manager replacement protections passed again. All six migration checksums match and the live schema has no drift. Only M06 changes are included in the local commit.

M06 is committed locally after final verification. No remote or push is created. M07 has not begun.
