import { localCalendarDate } from "./project-rules";
import { assignmentActions } from "./assignment-rules";
import { workTimeActions } from "./work-time-rules";
import { blockerActions } from "./blocker-rules";
export const taskPriorities = ["low", "medium", "high", "critical"] as const;
export const taskStatuses = [
  "open",
  "in_progress",
  "in_review",
  "changes_requested",
  "completed",
  "cancelled",
] as const;
export const unfinishedTaskStatuses = [
  "open",
  "in_progress",
  "in_review",
  "changes_requested",
] as const;
export function isTaskTerminal(status: string) {
  return status === "completed" || status === "cancelled";
}
export function taskDisplayStatus(task: {
  status: string;
  assignmentStatus: string;
}) {
  return task.status === "open" && task.assignmentStatus === "accepted"
    ? "Ready to Start"
    : taskStatusLabels[task.status];
}
export const priorityLabels: Record<string, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  critical: "Critical",
};
export const taskStatusLabels: Record<string, string> = {
  open: "Open",
  in_progress: "In Progress",
  in_review: "In Review",
  changes_requested: "Changes Requested",
  completed: "Completed",
  cancelled: "Cancelled",
};
export const taskActionLabels: Record<string, string> = {
  task_commented: "Comment posted",
  ...blockerActions,
  ...workTimeActions,
  ...assignmentActions,
  task_created: "Task created",
  subtask_created: "Subtask created",
  task_updated: "Task updated",
  task_cancelled: "Task cancelled",
  reviewer_unavailable: "Reviewer unavailable — Manager action required",
  task_started: "Work started",
  task_progress: "Progress update",
  task_submitted: "Work submitted for review",
  task_changes_requested: "Changes requested",
  task_resumed: "Work resumed after changes",
  task_completed: "Task completed",
  task_reopened: "Task reopened",
};
export function isTaskOverdue(
  dueDate: string | null,
  status: string,
  now = new Date(),
) {
  return (
    !!dueDate &&
    !isTaskTerminal(status) &&
    dueDate.slice(0, 10) < localCalendarDate(now)
  );
}
