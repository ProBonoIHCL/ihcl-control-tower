# Milestone 11 — Employee workspace: My Work

Started from committed M10 `593c5b215089cedd7956abc4dfdca9913cdc5638` and a clean working tree. README, M01–M10 notes, the installed Next.js Route Handler/useRouter guides, authorization, assignment, lifecycle, blocker, activity and timer implementations were reviewed. Baseline lint, TypeScript, 42 unit tests and 141 PostgreSQL integration tests passed. No dependencies, permission framework or workflow engine were added.

## Workspace and reuse

`/my-work` now has a compact personal overview and one prominent **Needs My Action** queue, followed by the existing persistent timer, expandable **My Active Tasks** with text/status filters, compact **Waiting on Others** and **Upcoming Deadlines** sections, and **Today's Plan** with other planned dates. Task/project links and existing review, blocker and session-history routes remain available. Empty states, errors, accessible native forms, pending controls and responsive layouts reuse the current design system.

Accept/reject reuse AssignmentAcknowledgement and the M06 command. Start Work/Resume After Changes call M07 lifecycle commands. Blocker resolution reuses ResolveBlocker and the M09 command, including Manager override reasons. Reviews, evidence and complex management resolution open Task Details. Quick Start Timer and MyWorkTimer reuse M08 controls, server snapshots, intervals, corrections and polling. Starting lifecycle work still does not create time records.

Only successful explicit mutations (or a stale/denied command needing fresh state) refresh the current route once through the existing save hooks. Planning does not navigate away. No workspace polling, per-second network refresh, router-refresh effect or real-time connection was added. Existing timer polls remain bounded and independent of route refreshes. The overview's recorded-time value is explicitly a server snapshot; the timer maintains its own refreshed total.

## Counts and responsibility

The server reads the current authenticated identity and current memberships. It calls existing `withBlocker` and `taskActionOwner` for effective responsibility, including unavailable-resolver and missing-reviewer Manager fallback. The browser does not decide ownership.

- **Needs My Action:** distinct nonterminal tasks in accessible nonterminal projects whose authoritative action owner is this user. One open blocker represents one task, not a second count. Includes unassigned/rejected and eligibility-resolution work for the designated Manager.
- **Due Soon:** this user's current Pending Acceptance/Accepted nonterminal assignments due today through calendar date **today + 7**, inclusive, in Asia/Kolkata. Overdue work is shown separately in deadlines and is not in Due Soon.
- **Waiting on Others:** those current assignments whose effective action owner is another user. Includes open blockers, submitted reviews and explicit Manager-resolution responsibility. Waiting dates use persisted blocker/submission timestamps when available; unknown waiting start times are not invented.
- **Today's Recorded Work Time:** the existing personalWorkTime calculation from actual active intervals overlapping organization midnight-to-midnight, including cross-midnight sessions and the existing correction-allocation policy. Pauses do not accumulate time.

Categories intentionally overlap. Active Tasks includes accepted Open (Ready to Start), In Progress, Changes Requested and In Review assignments; pending acknowledgement remains in the action queue. Completed/cancelled work leaves these live queues, while its final status and history remain on Task Details. Projects On Hold remain visible with a clear indicator; execution/timer shortcuts are withheld. Closed projects/tasks do not appear as active commitments.

Action ordering is overdue first, then blocker resolution, review decisions, acknowledgement, changes requested and other work. Priority, due date and stable task ID break ties. Critical and overdue badges remain visible. This is an attention order, not a productivity ranking.

## Personal planning and migrations

TaskPlan stores a task, authenticated employee, nullable calendar planned date, revision and timestamps. `(employeeId, taskId)` is unique, `(employeeId, plannedDate)` is indexed, and restrictive foreign keys retain stable references. Null means the employee cleared that plan; its revision is retained to prevent a delayed pre-removal request from recreating it. Revision/project-version conflicts are rejected with a useful refresh message. Repeating an unchanged current plan is a no-op.

The strict origin/JSON-checked POST `/api/my-work/plan` accepts only task/project IDs, planned date, plan revision and current project revision. It reauthorizes inside the existing shared advisory transaction and permits only an eligible current assignee's Pending Acceptance/Accepted nonterminal work. No employee ID, workflow fields or deadlines are accepted. Planning is allowed while blocked or On Hold because it changes only a personal intention. It never updates Task, Project, activity, blockers, submissions, owners or work sessions.

Two additive M11 migrations are retained, giving **12 migrations in total**:

1. `20261103090000_personal_task_plans` creates TaskPlan and an atomic task-update cleanup trigger. Reassignment (including reassignment back), rejection, assignment withdrawal, completion and cancellation clear obsolete personal plans. Reopening never resurrects them. Cleanup changes no workflow/history and shares the originating mutation's transaction.
2. `20261103091000_retain_plan_revisions` makes plannedDate nullable to retain cleared revisions. This small follow-up was added after concurrency review; the already applied first M11 migration was preserved unchanged.

Existing application-table fingerprints matched before/after the first additive migration. The follow-up only relaxes the new table's nullability. No database reset, operational seed or fake work activity was used. Earlier uncompleted dates stay visible under Other planned work; they are not automatically carried into today. Future dates can be moved or cleared. No hourly/recurring scheduling exists.

## Privacy, queries and limits

My Work always uses the session identity, even if a caller supplies an unrelated identity query parameter. Only current project members with Employee/Manager eligibility enter operational queues. Department Heads and Administrators do not receive other employees' workspace/planning data. Named reviews require that user's current membership and operational eligibility; disabled/revoked sessions lose access. Existing personal-time redaction after project access removal remains unchanged. Task/project APIs do not expose personal plans.

The workspace uses one repeatable-read snapshot for counts and task categories, with keyset batches of 200 relevant nonterminal tasks, relation batches rather than per-task authorization queries, and 25 rows per displayed section/page. Exact counts scan the user's relevant departmental work; this deliberately favors a small, maintainable departmental read model over a second SQL ownership algorithm or cached counters. Lists use deterministic ordering. The separately authorized personal-time snapshot uses the existing M08 read service. Counts and time can be captured a few milliseconds apart.

The bounded M06–M09 API fields remain for existing callers, derived from the same task rows. The UI consolidates their former separate action groups. Search/status filter only Active Tasks, not overview totals or responsibility queues. Repeated page query parameters use their last value, consistent with the API, rather than passing an array to string filters. Explicit refresh/navigation and mutation refresh supply current shared workflow state; there is no live cross-user subscription. Browser automation uses Chromium desktop/mobile emulation.

## Verification

Focused unit tests cover calendar boundaries, attention ordering, strict planning validation and spoofed fields. PostgreSQL tests cover privacy/current sessions, acknowledgement and execution states, review/revision cycles, authoritative blocker/Manager responsibility, exact counts, stable bounded pagination, plan create/move/clear, stale and concurrent commands, cleared-revision replay, reassignment/completion/cancellation/reopening cleanup, planning versus reassignment, unchanged task/project/history/time/blockers, and planning exclusion from operational DTOs. The final two-employee cleanup test also verifies that reassignment and cancellation expire only the affected task's plans: other tasks' plans, including another employee's private date, retain their exact rows, while existing activity and an unrelated Running work session remain unchanged. The only new operational events are the legitimate reassignment and cancellation themselves.

The new browser journey uses real Manager/Employee sessions for acceptance, Start Work, today's plan persistence, timer Start/Pause/Resume/Stop, submission, requested changes, resubmission and approval, ending with correct queues/counts and expired plans. It checks unchanged task commitments, retained documents, accessibility and horizontal overflow on both viewports. Existing M06–M09 browser locators now target the consolidated action queue while retaining their original workflow assertions. The original long-interval timer and idle-page reload regressions remain in the full suite.

Verification on 3 November 2026 passed lint, TypeScript, formatting, production build, all 45 unit tests and all 150 PostgreSQL integration tests. The full production Playwright suite passed 39 tests, with one intentional desktop skip for the mobile-only drawer. Both desktop/mobile workspace journeys passed again after the final repeated-query normalization and UI search/filter assertions. These include a deliberately stale planning command, a visible conflict after refresh and successful retry. Desktop/mobile screenshots, accessibility and overflow checks pass.

Both Webpack development checks passed: idle employee/administrator navigation and the complete workspace journey. An initial cached run logged a nonblocking authentication static-path syntax diagnostic; after archiving only the generated development cache, a fresh run passed both checks without that diagnostic. No authentication or development/production configuration was changed. Inherited PostgreSQL-driver and test-color warnings remain non-failing.

All 12 migrations are applied with matching file checksums and no schema drift. Live SQL, healthy/unavailable-database HTTP checks and the final production preview health check pass. Disposable test databases clean themselves up; the application database was neither seeded nor cleared. The commit audit includes exactly 22 intended M11 files, with no private environment values, generated artifacts or unrelated changes. The production preview is available at `http://localhost:3000`.

M11 is approved for a local commit after final verification. No push, remote or M12 work is authorized.
