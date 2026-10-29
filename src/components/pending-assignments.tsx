"use client";
import Link from "next/link";
import type { pendingAssignments } from "@/lib/assignments";
import { priorityLabels } from "@/lib/task-rules";
import { formatCalendarDate, organizationTimeZone } from "@/lib/project-rules";
import { AssignmentAcknowledgement } from "./task-assignment";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
export function PendingAssignments({
  data,
}: {
  data: Awaited<ReturnType<typeof pendingAssignments>>;
}) {
  return (
    <section aria-label="Pending assignments" className="space-y-4">
      <h2 className="text-xl font-semibold">Pending Assignments</h2>
      {!data.tasks.length && (
        <p className="rounded-xl border border-dashed border-border bg-white p-6 text-sm text-muted-foreground">
          No pending assignments. New work requiring your acknowledgement will
          appear here.
        </p>
      )}
      {data.tasks.map((t) => (
        <article
          key={t.id}
          className="rounded-xl border border-border bg-white p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="min-w-0 break-words font-semibold">
              <Link
                className="underline underline-offset-4"
                href={`/projects/${t.projectId}/tasks/${t.id}`}
              >
                {t.title}
              </Link>
            </h3>
            <Badge>{priorityLabels[t.priority]}</Badge>
          </div>
          <p className="mt-3 break-words text-sm text-muted-foreground">
            {t.project.name} · Due {formatCalendarDate(t.dueDate)}
          </p>
          <p className="mb-4 mt-2 text-xs text-muted-foreground">
            Assigned by {t.assignedBy?.name} ·{" "}
            {t.assignedAt &&
              new Intl.DateTimeFormat("en-IN", {
                timeZone: organizationTimeZone,
                dateStyle: "medium",
                timeStyle: "short",
              }).format(new Date(t.assignedAt))}{" "}
            IST
          </p>
          <p className="mb-4 text-sm font-medium">Action Required By: You</p>
          <AssignmentAcknowledgement
            projectId={t.projectId}
            taskId={t.id}
            version={t.project.version}
            title={t.title}
          />
        </article>
      ))}
      <nav
        className="flex justify-between gap-3"
        aria-label="Pending assignments pagination"
      >
        {data.page > 1 ? (
          <Button asChild variant="outline">
            <Link href={`?page=${data.page - 1}`}>Previous assignments</Link>
          </Button>
        ) : (
          <span />
        )}
        {data.hasNext && (
          <Button asChild variant="outline">
            <Link href={`?page=${data.page + 1}`}>Next assignments</Link>
          </Button>
        )}
      </nav>
    </section>
  );
}
