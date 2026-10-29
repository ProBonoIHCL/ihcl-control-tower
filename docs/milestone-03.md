# Milestone 03 — Teams, roles and access control

Started from committed M02 (`6414bfe`) with a clean working tree. The committed M01/M02 unit, PostgreSQL and browser checks passed before implementation.

## Role and permission design

The four primary application roles are Employee, Manager, Department Head and Administrator. Better Auth's existing `User.role = admin` remains the only administrator capability. `User.operationalRole` stores the three non-administrator roles; `primaryRole()` derives Administrator for existing admins. Administrator assignment sets the unused underlying operational value to Employee. The UI and mutation API expose one primary-role choice, never independent editable administrator flags.

`roles.ts` contains explicit shared permission decisions and display labels. `authorization.ts` validates a database-backed session and reads the current User record before granting a permission. Page guards use the same decisions. Account, team, membership, role and activity administration require Better Auth admin capability. Department Heads gain only department-directory visibility; Managers and Employees see their own teams. No project permissions, project membership tables or deliverable approval authority exist yet. M04 must check actual project membership/assignment in addition to operational eligibility.

The raw Better Auth role-changing endpoint remains blocked. The application role workflow calls Better Auth's supported server `setRole` API inside the same transaction as the operational-role update and activity entry. The existing advisory lock protects last-administrator and concurrent account/role changes. Active admins cannot be demoted or disabled if they are the last active admin. Disabling accounts and password recovery preserve M02 session revocation behavior.

## Data and history

Migration `20261029052750_teams_roles_access` preserves M01/M02 records and adds:

- `User.operationalRole`, default Employee; existing admins remain admins through their unchanged Better Auth capability.
- `Team`: stable ID, name, normalized unique name key, description, active flag and timestamps.
- `TeamMembership`: composite primary key `(teamId, userId)`, creation time and a user index. Users can join multiple teams; duplicate membership fails at the database level.
- `AdminActivity`: actor, action, team/user references, timestamp and small change details. Indexed by team, subject user and time. References are restricted against destructive deletion.

Team names remain unique across active and inactive teams to avoid ambiguous retained identities. Deactivation keeps memberships and history. New memberships require an active team and active account; removals can clean up inactive-team memberships. No hard deletion, company hierarchy, permission tables or seed data were added.

Administrative changes and their history entries commit or roll back together. Role history includes previous and new primary role; team edits retain previous/new name, description and status. A single save that both renames and deactivates a team records the status action and retains both changes in its details. Account/password data is never included in the history.

## Screens and APIs

- `/team`: current permitted team/member directory, with no member emails or recovery fields. Disabled members are hidden from non-admin views; inactive teams remain visible to their members.
- `/settings/teams`: administrator team editing, activation/deactivation and membership management.
- `/settings/users`: existing account controls plus role changes, team membership controls and role/team filters.
- `/settings/profile`: the signed-in person's name, email, primary role and memberships.
- `/settings/activity`: administrator-only, paginated administrative history.
- `/api/teams`, `/api/teams/[id]`, `/api/teams/[id]/members`, `/api/users/[id]/role`: current-session authorization, JSON/origin validation and transactional mutations. Existing account APIs now use the same authorization layer.

No dependency upgrades or new packages were needed. Existing authentication, empty project/task/report sections and local development commands are preserved. No M04 feature was started.

## Verification and limits

Tests cover administration, duplicate names/memberships, multiple teams, read-only directory scope, privacy, manager/head denials, self-escalation denial, last-admin protection, role changes with existing cookies, disabled access and actor attribution. The browser journey covers team creation, member assignment/removal, role changes, filtering, profile updates, inactive-team retention and visible history on desktop and mobile. All earlier M01/M02 checks are retained.

The directory and administrator selection lists are designed for a small internal department. User accounts and history are paginated; team lists and member pickers load the department's current records without enterprise search infrastructure. Browser verification uses Chromium desktop/mobile emulation. Corporate production authentication policy and the inherited lint-toolchain limitation remain as documented in the README/M02 notes.

Verified on 29 October 2026: 16 unit tests, 29 real-PostgreSQL integration tests and 21 browser tests passed. One desktop run of the mobile-only drawer test is intentionally skipped. Lint, strict type checking, formatting, production build and real database health checks passed. All three migrations are applied with matching checksums and no schema drift. Desktop/mobile team and role-management screenshots were inspected. The application database contains no seeded accounts, teams, memberships or activity records, and temporary test databases were removed.

M03 changes remain uncommitted. No Git remote or push was created. M04 has not begun.
