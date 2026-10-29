import { localCalendarDate } from "./project-rules";
import { assignmentActions } from "./assignment-rules";
export const taskPriorities = ["low", "medium", "high", "critical"] as const;
export const taskStatuses = ["open", "cancelled"] as const;
export const priorityLabels: Record<string, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  critical: "Critical",
};
export const taskStatusLabels: Record<string, string> = {
  open: "Open",
  cancelled: "Cancelled",
};
export const taskActionLabels: Record<string, string> = {
  ...assignmentActions,
  task_created: "Task created",
  subtask_created: "Subtask created",
  task_updated: "Task updated",
  task_cancelled: "Task cancelled",
};
export function isTaskOverdue(
  dueDate: string | null,
  status: string,
  now = new Date(),
) {
  return (
    !!dueDate &&
    status === "open" &&
    dueDate.slice(0, 10) < localCalendarDate(now)
  );
}
