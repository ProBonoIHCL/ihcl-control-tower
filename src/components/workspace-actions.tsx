"use client";
import type { Workspace } from "@/lib/my-work";
import { Field, useProjectSave } from "./project-fields";
import { Button } from "./ui/button";
type Task = Workspace["sections"]["needs"]["tasks"][number];
export function WorkspaceStart({ task, size }: { task: Task; size?: "sm" }) {
  const { save, pending, feedback } = useProjectSave();
  const resume = task.status === "changes_requested";
  return (
    <div className="space-y-2">
      {feedback}
      <Button
        size={size}
        disabled={pending}
        onClick={() =>
          save(
            `/api/projects/${task.projectId}/tasks/${task.id}/lifecycle`,
            {
              action: resume ? "resume" : "start",
              version: task.project.version,
            },
            resume ? "Work resumed." : "Work started.",
          )
        }
      >
        {resume ? "Resume work" : "Start work"}
      </Button>
    </div>
  );
}
export function PlanTask({ task, today }: { task: Task; today: string }) {
  const { save, pending, feedback } = useProjectSave();
  const change = (plannedDate: string | null) =>
    save(
      "/api/my-work/plan",
      {
        taskId: task.id,
        projectId: task.projectId,
        projectVersion: task.project.version,
        version: task.planVersion,
        plannedDate,
      },
      plannedDate ? "Plan saved." : "Removed from your plan.",
    );
  return (
    <details className="text-sm">
      <summary className="cursor-pointer py-2 font-medium">
        {task.plan ? "Change plan" : "Plan this task"}
      </summary>
      <div className="mt-3 space-y-3">
        {feedback}
        <form
          method="post"
          key={task.planVersion}
          aria-label={`Plan ${task.title}`}
          onSubmit={async (e) => {
            e.preventDefault();
            await change(
              String(new FormData(e.currentTarget).get("plannedDate")),
            );
          }}
        >
          <fieldset
            disabled={pending}
            className="flex flex-wrap items-end gap-3"
          >
            <Field
              label="Plan for"
              name="plannedDate"
              type="date"
              required
              value={task.plan?.plannedDate.slice(0, 10) ?? today}
            />
            <Button type="submit" variant="outline">
              Save
            </Button>
          </fieldset>
        </form>
        <div className="flex flex-wrap gap-3">
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => change(today)}
          >
            Plan for today
          </Button>
          {task.plan && (
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => change(null)}
            >
              Remove from plan
            </Button>
          )}
        </div>
      </div>
    </details>
  );
}
