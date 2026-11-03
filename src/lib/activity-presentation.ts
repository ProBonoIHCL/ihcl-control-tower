import {
  taskActionLabels,
  taskStatusLabels,
  priorityLabels,
} from "./task-rules";
import { assignmentLabels } from "./assignment-rules";
import { formatCalendarDate, organizationTimeZone } from "./project-rules";
import { formatWorkTime } from "./work-time-rules";
import { deliverableUrl } from "./lifecycle-validation";

export function detailObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
const fields: Record<string, string> = {
  title: "Title",
  description: "Description",
  priority: "Priority",
  dueDate: "Due date",
  estimatedHours: "Estimated effort (hours)",
  milestone: "Milestone",
  status: "Status",
  assignmentStatus: "Assignment",
  assigneeName: "Accountable owner",
  reviewerName: "Reviewer",
  assignedByName: "Assigned by",
  rejectionReason: "Rejection reason",
  cancellationReason: "Cancellation reason",
  timerState: "Timer state",
  recordedMilliseconds: "Recorded active time",
  effectiveMilliseconds: "Effective active time",
  resolverName: "Resolver",
};
function valueText(key: string, value: unknown) {
  if (value === null || value === undefined || value === "") return "Not set";
  if (key.endsWith("Milliseconds"))
    return typeof value === "number" &&
      Number.isSafeInteger(value) &&
      value >= 0
      ? formatWorkTime(value)
      : "Not recorded";
  if (
    typeof value !== "string" &&
    typeof value !== "number" &&
    typeof value !== "boolean"
  )
    return "Not recorded";
  const text = String(value);
  if (key === "status") return taskStatusLabels[text] ?? text;
  if (key === "assignmentStatus") return assignmentLabels[text] ?? text;
  if (key === "priority") return priorityLabels[text] ?? text;
  if (key === "dueDate")
    return /^\d{4}-\d{2}-\d{2}/.test(text) && !Number.isNaN(Date.parse(text))
      ? formatCalendarDate(text)
      : text;
  if (key === "timerState") return text.charAt(0).toUpperCase() + text.slice(1);
  return text;
}
export function activityTimestamp(value: string) {
  return (
    new Intl.DateTimeFormat("en-IN", {
      timeZone: organizationTimeZone,
      dateStyle: "medium",
      timeStyle: "medium",
    }).format(new Date(value)) + " IST"
  );
}
type ActivitySource = {
  id: string;
  action: string;
  createdAt: Date;
  actor: { id: string; name: string };
  details: unknown;
  workSessionId: string | null;
  comment: { id: string; text: string } | null;
};
type Submission = {
  id: string;
  note: string;
  deliverableUrl: string | null;
  reviewNote: string | null;
};
export function presentActivity(row: ActivitySource, submission?: Submission) {
  const d = detailObject(row.details),
    before = detailObject(d.previous),
    after = detailObject(d.next);
  const details: string[] = [];
  for (const [key, label] of Object.entries(fields)) {
    const previousText = valueText(key, before[key]);
    const nextText = valueText(key, after[key]);
    if (key in after && previousText !== nextText)
      details.push(
        key in before
          ? `${label}: ${previousText} → ${nextText}`
          : `${label}: ${nextText}`,
      );
  }
  if (typeof d.reason === "string") details.push(`Reason: ${d.reason}`);
  if (typeof d.note === "string") details.push(d.note);
  if (typeof d.resolverName === "string")
    details.push(`Resolver: ${d.resolverName}`);
  if (d.managerOverride === true) details.push("Manager override recorded.");
  if (d.onBehalf === true)
    details.push("Reported by the Manager on behalf of the task.");
  if (submission) {
    if (row.action === "task_submitted") details.push(submission.note);
    else if (submission.reviewNote) details.push(submission.reviewNote);
  }
  const safeUrl =
    submission && row.action === "task_submitted"
      ? deliverableUrl.safeParse(submission.deliverableUrl)
      : null;
  const reference = row.workSessionId
    ? { href: "#work-timer", label: "View work sessions" }
    : submission
      ? {
          href: "#submissions",
          label: "View submission history",
        }
      : row.action.startsWith("blocker_")
        ? { href: "#blockers", label: "View blockers" }
        : null;
  let description = taskActionLabels[row.action] ?? "Task activity";
  if (
    row.action === "task_reassigned" &&
    typeof before.assigneeName === "string" &&
    typeof after.assigneeName === "string"
  )
    description = `Task reassigned from ${before.assigneeName} to ${after.assigneeName}.`;
  if (row.action === "task_changes_requested")
    description = "Reviewer requested changes.";
  return {
    id: row.id,
    type: row.action,
    label: taskActionLabels[row.action] ?? "Task activity",
    actor: row.actor,
    createdAt: row.createdAt.toISOString(),
    description,
    details,
    comment: row.comment,
    reference,
    deliverableUrl: safeUrl?.success ? safeUrl.data : null,
  };
}
