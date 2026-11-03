export function dueWindow(
  due: Date | null,
  today: string,
): "overdue" | "today" | "soon" | null {
  if (!due) return null;
  const date = due.toISOString().slice(0, 10),
    end = new Date(today + "T00:00:00Z");
  end.setUTCDate(end.getUTCDate() + 7);
  return date < today
    ? "overdue"
    : date === today
      ? "today"
      : date <= end.toISOString().slice(0, 10)
        ? "soon"
        : null;
}
export function attentionReason(
  t: {
    assignmentStatus: string;
    status: string;
    reviewerId: string | null;
    blocker: unknown;
  },
  userId: string,
) {
  if (t.assignmentStatus === "accepted" && !t.reviewerId)
    return "Manager resolution required";
  if (t.blocker) return "Blocker to resolve";
  if (t.status === "in_review")
    return t.reviewerId === userId
      ? "Review decision required"
      : "Waiting for review";
  if (t.assignmentStatus === "pending_acceptance")
    return "Acknowledge assignment";
  if (t.assignmentStatus === "rejected" || t.assignmentStatus === "unassigned")
    return "Manager resolution required";
  if (t.status === "changes_requested") return "Changes requested";
  return t.status === "in_progress" ? "Continue work" : "Ready to start";
}
const priorities: Record<string, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};
export function compareAttention(
  a: { id: string; priority: string; dueDate: Date | null; reason: string },
  b: typeof a,
  today: string,
) {
  const rank = (t: typeof a) =>
    dueWindow(t.dueDate, today) === "overdue"
      ? 0
      : ((
          {
            "Blocker to resolve": 1,
            "Review decision required": 2,
            "Acknowledge assignment": 3,
            "Changes requested": 4,
          } as Record<string, number>
        )[t.reason] ?? 5);
  return (
    rank(a) - rank(b) ||
    priorities[a.priority] - priorities[b.priority] ||
    (a.dueDate?.valueOf() ?? Infinity) - (b.dueDate?.valueOf() ?? Infinity) ||
    a.id.localeCompare(b.id)
  );
}
