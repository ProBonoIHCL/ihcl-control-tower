# Milestone 12 — Manager & Department Head dashboards

Started from committed M11 `f0ad536047368f1114cde33b2f5b73e438ac4317` and a clean working tree. README, M01–M11 notes, the installed Next.js Route Handler/page guides, authorization, ownership, task lifecycle, blocker, timer and workspace implementations were reviewed. Baseline lint, TypeScript, 45 unit tests and 150 PostgreSQL integration tests passed.

## Reporting and reuse

`/reports` replaces the placeholder with a Manager Dashboard or Department Dashboard according to the existing primary role. Overview cards lead to scoped task records or project delivery. Management attention lists actual next actions separately from overdue commitments, blocker/review backlogs and management-resolution items. Delivery watch includes nonterminal project/milestone targets overdue or due within seven organization calendar days. Existing task/project/milestone routes remain the operational drill-downs; review links do not confer new authority.

The project table supports name search, status, Manager, overdue-work and blocked-work filters. Scope filters apply to every count/list, including workload. A project-specific link retains that scope until cleared. Task, project, milestone, attention and workload lists paginate at 25 records. Native tables provide labelled keyboard-focusable horizontal scrolling on narrow viewports. Employee workload is secondary/expandable on the overview and has a focused tab. Empty states, badges, progress bars, fields and buttons reuse the existing design system. There are no decorative charts or additional dependencies.

The read model calls existing `authorizeRequest`, `primaryRole`, `withBlocker`, `taskActionOwner`, `attentionReason`, `compareAttention`, `dueWindow`, task terminal rules, organization calendar helpers, M08 `activeMilliseconds` and `overlappingWork`. Only the visibility of the existing pure M08 duration helper changes (exported); its calculation and all mutation services remain unchanged. No competing ownership logic, workflow command or stored report counter is introduced.

## Definitions and consistency

- Managed/Total Projects: projects inside the currently authorized, filtered scope. Active Projects: that scope with Active status.
- Open Tasks: all nonterminal task records (parents and subtasks); Completed Tasks: actual Completed records. Cancelled records are excluded from both.
- Overdue Tasks: nonterminal records with a due date before the current organization calendar date, not a rolling 24-hour comparison.
- Pending Reviews: In Review, accepted assignment, open project, no blocker, distinct eligible active member assignee/reviewer and a current matching undecided, non-invalidated submission. Review eligibility follows M07.
- Open Blockers: unresolved blocker records. Current action uses M09 resolver eligibility/fallback through the existing ownership calculation.
- Management attention: nonterminal tasks whose authoritative current action owner is that project's designated Manager. Overdue alone does not imply management ownership. Department Heads see this responsibility without gaining approval authority.
- Task Completion: Completed non-cancelled leaf tasks / all non-cancelled leaf tasks, rounded to the nearest percent. Any parent with subtasks is excluded, including a parent whose children are all cancelled. No eligible leaves yields `null`, displayed as **No tasks**. Cancelled work never counts as completed. Raw task counts intentionally include parent records; only the completion percentage uses leaves.
- Workload: current members and actual assignee/time contributors in scoped projects, grouped by user ID, alphabetically rather than ranked. Open assignments include Pending Acceptance and Accepted nonterminal tasks. Overdue/In Progress assignment counts and sums of entered estimated hours use that same set. Estimates are not remaining effort. Each task is counted once regardless of team membership.

Metric and employee-count links use the same backend scope and task predicates, preserving count-to-record consistency. Task categories overlap. Filtered/paginated requests always authorize before querying records or aggregating.

## Weekly recorded time

The default window is the current Monday–Sunday organization calendar week in Asia/Kolkata. Dates and the server snapshot time are displayed. Timestamps remain UTC. M08 active intervals are clipped to the half-open week boundary and server clock, excluding pauses and future duration. A running session contributes only elapsed active time as of that snapshot. Latest corrections retain earliest active time according to the existing M08 rule, so all intervals of a boundary-overlapping session are available to consume that correction budget correctly. Totals never sum the full session duration into two weeks. Historical contributors remain attributable even after membership changes. Reports return only user identity and aggregated duration, not raw session notes or private plans.

## Authorization and privacy

Managers must be the designated Manager and current project member. Being an ordinary member of an unrelated managed project does not permit its report. Department Heads have department-wide read-only operational visibility. Employees and Administrators receive 403 from `/api/reports`; the page redirects them to My Work and navigation hides Reports. Existing sessions are checked against current account, role, Manager and membership records. Explicit out-of-scope project requests return generic 404 before aggregation. Changing filters cannot widen authorized scope. Disabled accounts remain denied.

Reports use a dedicated allowlisted DTO. Membership role/eligibility fields are used only internally. No query reads TaskPlan, no planning dates are serialized, and no planning/workflow/time/history records are written. Existing task APIs continue to enforce their own operation permissions after drill-down.

## Data access and performance

One repeatable-read transaction supplies internally consistent counts and lists with a database-clock snapshot. Project scope precedes SQL status/leaf aggregation. Relevant nonterminal/blocker task rows and boundary-overlapping sessions are read in keyset batches of 200 with batched relations, not per-task database queries. Eligibility sets are computed once per project. Complete/cancelled task drill-downs use database count and pagination. Only the requested 25 rows per section are returned to the browser.

Exact authoritative ownership counts require scanning relevant scoped task records on the server, as in M11; there is no second SQL ownership engine, cache or background reporting service. All scoped project metadata is read server-side, appropriate for departmental use. This is not a large-scale analytics implementation. No automatic polling or route-refresh effect is added. Only the explicit refresh button refreshes the route; navigating after a review obtains updated figures.

## Verification

Focused tests exercise current project authorization before aggregation, department visibility, Employee/Admin denial, transfer/revocation/disabled existing sessions, scoped filters/counts/drill-downs, review eligibility, blocker Manager fallback, UTC/calendar boundaries, leaf completion and empty/cancelled-child cases. Workload tests cover estimates, assignments, cross-week intervals, pauses, corrections, running snapshots and unrelated-project exclusion. Real private planning remains unchanged and absent from both Manager/Head serialized reports. A 260-task fixture verifies counts across query batches and disjoint 25-row pages; measured duration is logged rather than used as a flaky performance threshold.

The browser journey covers Manager overview → overdue metric → task approval → updated report counts, Department Head blocker drill-down, read-only controls, Employee API/page rejection, desktop/mobile accessibility and overflow, and retained-document/no-report-request checks while idle. The complete prior workflow and long-interval reload regressions remain in the suite.

Verification on 3 November 2026 passed lint, TypeScript, formatting, the production build, all **48 unit tests** and all **160 PostgreSQL integration tests**. All **39 existing production browser tests** passed, with the intentional desktop skip for the mobile-only drawer. Both new dashboard journeys then passed on desktop/mobile after correcting a test selector and a metric-card accessible-name mismatch: **41 passing browser cases in total, one intentional skip**. Accessibility and viewport-overflow checks pass. The final dashboard tests also create an independently managed project and verify that Manager requests cannot retrieve its report while the Department Head sees the wider department.

Live SQL/HTTP connectivity checks passed, all **12 applied migration checksums match**, and Prisma reports no schema drift. Schema, dependency manifests and migration files are unchanged. Test runners removed their disposable databases. Inherited PostgreSQL-driver concurrency deprecation and test-color warnings remain non-failing.

Both Webpack development checks passed: the complete reporting journey and the idle Employee/Administrator reload regression. The initial development test attempt encountered an existing same-repository dev server holding the Next.js lock; after stopping that server, the isolated checks passed. The latest production preview was restarted at `http://localhost:3000` and returns healthy database connectivity. No development/production configuration was changed.

Final Git audit: 17 intended M12 files (seven modified, ten new), nothing staged, no credential patterns in the new reporting files, no tracked environment/generated/test-output files and no remote. The application database was not seeded or cleared. M13 has not begun.

## Database and delivery

No schema changes, migrations, dependencies, seed records or new infrastructure. The existing 12 migrations are retained unchanged. Test data lives only in disposable databases; the application database is not seeded, reset or cleared. M12 remains uncommitted. No remote/push or M13 work is included.
