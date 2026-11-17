# Milestone 13 — In-app notifications & deadline reminders

Started from the committed UI redesign (`859c319`) on a clean working tree. The assignment, lifecycle, blocker, responsibility-transfer, project and activity services, the Prisma schema and the transaction patterns were reviewed first. The redesign had no notification bell; M13 adds one. No dependency was upgraded.

## Notification events and recipients

Notifications are created only by server-side workflow changes, using the existing responsibility rules. The actor is never notified about their own action, and disabled accounts receive nothing.

| Event (existing activity)                                                                         | Notification                     | Recipient                              |
| ------------------------------------------------------------------------------------------------- | -------------------------------- | -------------------------------------- |
| `task_assigned`                                                                                   | New task assigned                | New assignee                           |
| `task_reassigned`                                                                                 | Task reassigned to you           | New assignee                           |
| `assignment_rejected`                                                                             | Assignment rejected              | Project Manager                        |
| `task_submitted`                                                                                  | Work submitted for review        | Named reviewer                         |
| `task_changes_requested`                                                                          | Changes requested                | Accountable assignee                   |
| `task_completed` (approval)                                                                       | Submission approved              | Accountable assignee                   |
| `blocker_reported`                                                                                | Blocker to resolve               | Named resolver                         |
| `blocker_resolver_changed`                                                                        | You are now the blocker resolver | New resolver                           |
| `blocker_resolved`                                                                                | Blocker resolved                 | Accountable assignee                   |
| `reviewer_unavailable`, `assignment_returned`, `blocker_resolver_unavailable` (emergency disable) | Manager action required          | The project's Manager after the change |
| `project_manager_transferred` (normal and emergency)                                              | You now manage a project         | Incoming Manager                       |

Acceptance, start, resume, progress, comments and timers produce no notifications. Emergency responsibility removal notifies after every change in the transaction, so a replacement Manager, not the disabled one, receives management-resolution notices.

## Persistence

Additive migration `20261117090000_notifications`: a `NotificationType` enum and a `notification` table (id, recipient, type, title, message, optional project and task, `createdAt`, `readAt`, unique `dedupeKey`). Foreign keys to user, project and task use `RESTRICT`; indexes cover the inbox order (`recipientId, createdAt DESC, id DESC`), unread counts (`recipientId, readAt`) and task lookups. No existing table or row changes.

## Transactions and deduplication

Each workflow service now keeps the id of the activity row it already writes and calls `notifyEvent` in the same interactive transaction. The dedupe key is `<activityId>:<recipientId>`, inserted with `createMany({ skipDuplicates: true })`.

- A rejected or failed mutation (validation, stale version, lock) rolls back and leaves no notification.
- If the notification cannot be stored, the whole workflow change rolls back (verified with a database trigger that rejects the insert).
- A replayed request fails the existing project-version check, so it creates no second event; concurrent writes of the same key collapse to one row.

## Deadline reminders

`npm run notifications:remind` (`scripts/notifications-remind.ts`) computes today's organization calendar date (Asia/Kolkata, from the database clock), scans nonterminal tasks in non-closed projects in keyset batches of 200 and inserts missing reminders, then exits.

- **Due soon**: due date from today through two calendar days ahead. Title "Task due today" or "Task due soon".
- **Overdue**: due date before today, within the last seven days (`OVERDUE_LOOKBACK_DAYS`), so a first run or a missed week does not flood inboxes with historical deadlines.
- Recipient: the authoritative next-action owner (`actionOwnerId`: assignee, reviewer, eligible blocker resolver or Manager). When someone else holds the next action, the accepted assignee also receives a visibility reminder that names who it is waiting on and never says the action is theirs. Rejected and unassigned work follows the Manager rule.
- Key: `deadline:<type>:<taskId>:<dueDate>:<recipientId>`. Each reminder is sent once per task, recipient, deadline and type: repeated, daily or concurrent runs add nothing, Overdue is not repeated daily, and a changed due date is eligible again.

Reminders are not automatic until a scheduler runs the command once a day (see README); that is configured in M15.

## Inbox, bell and privacy

`/notifications` lists the signed-in user's own notifications, newest first, 25 per page, with All/Unread views, Mark as read/unread, Mark all as read, loading, error and empty states. **Open task** records the read and navigates; the destination page re-checks access. Reading never changes a workflow record.

The header bell and the sidebar entry show the unread count. The layout renders the initial count; the client re-reads `/api/notifications/count` after navigation, on window focus and after in-app actions (`useProjectSave` announces changes). There is no polling or WebSocket.

All endpoints call `authorizeRequest`, so unauthenticated and disabled accounts receive 401. Queries are scoped to `recipientId = current user`; another user's id behaves as not found (404), so Administrators, Department Heads and Managers cannot read or change other inboxes. Mutations require the application origin. For each page of results the current project scope is re-checked: notifications for projects the user can no longer open show "Notification unavailable" with no title, message, project name or link.

## Development server fix

`getDatabase()` caches its client on `globalThis`. A client created before `prisma generate` lacked the new model and crashed the layout in a long-running `next dev`. The cache is now replaced when it lacks any model the current schema defines. A first attempt that compared client classes broke under `next dev`, because pages and route handlers are separate bundles with their own class copies; the schema-based check avoids that. Production is unaffected.

## Verification

Final verification on 17 November 2026: ESLint, TypeScript, Prettier and the production build pass; **54 unit tests**, **176 PostgreSQL integration tests** and **43 Playwright cases** (desktop and mobile, one intentional mobile-only skip) pass. The Home, shell and notification journeys also pass against `next dev`. All 13 migration checksums match the database and Prisma reports no drift; a repeated `notifications:remind` run creates no new reminders. Coverage added: 6 unit tests (reminder windows, organization timezone, keys, wording, recipient mapping), 16 PostgreSQL integration tests (every event type, recipients, rollback, retry and concurrency dedupe, inbox scoping, read state, mark-all, direct API authorization, cross-origin rejection, revoked access, disabled accounts, reminder boundaries, terminal exclusion, repeated/concurrent runs, deadline changes, review and Manager routing) and one Playwright journey on desktop and mobile (assignment → bell → inbox → open → accept → start → submit → reviewer notified → approve → read/unread/mark-all, refresh persistence, accessibility, no horizontal overflow).

## Known limitations

- Role or membership changes that make a reviewer or resolver ineligible without an emergency disable write no task activity, so they create no management-resolution notification; the Manager still sees the task in My Work and Reports.
- Reminders run only when the scheduled command runs.
- Notification text is stored at creation time (task and project names); it is hidden, not rewritten, after access is revoked.
- The `pg` deprecation warning from Prisma's adapter (see M12 follow-up) is unchanged; notification writes follow the same transaction pattern.
