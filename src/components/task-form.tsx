"use client";
import { Field, Choice } from "./project-fields";
import { Button } from "./ui/button";
import { taskPriorities, priorityLabels } from "@/lib/task-rules";
export type TaskFields = {
  title: string;
  description: string;
  priority: string;
  dueDate: string | null;
  estimatedHours: string | null;
  milestoneId: string | null;
};
export function TaskForm({
  label,
  button,
  values,
  milestones,
  pending,
  onSave,
}: {
  label: string;
  button: string;
  values?: Partial<TaskFields>;
  milestones: { id: string; name: string; status: string }[];
  pending: boolean;
  onSave: (input: object) => Promise<unknown>;
}) {
  return (
    <form
      aria-label={label}
      className="mt-4 grid gap-4 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        await onSave({
          title: String(data.get("title") ?? ""),
          description: String(data.get("description") ?? ""),
          priority: data.get("priority"),
          dueDate: data.get("dueDate") || null,
          estimatedHours: data.get("estimatedHours")
            ? Number(data.get("estimatedHours"))
            : null,
          milestoneId: data.get("milestoneId") || null,
        });
      }}
    >
      <fieldset className="contents" disabled={pending}>
        <div className="sm:col-span-2">
          <Field
            label="Task title"
            name="title"
            value={values?.title}
            required
            maxLength={160}
          />
        </div>
        <div className="sm:col-span-2">
          <Field
            label="Description (optional)"
            name="description"
            value={values?.description}
            multiline
            maxLength={5000}
          />
        </div>
        <Choice
          label="Priority"
          name="priority"
          value={values?.priority ?? "medium"}
        >
          {taskPriorities.map((p) => (
            <option key={p} value={p}>
              {priorityLabels[p]}
            </option>
          ))}
        </Choice>
        <Field
          label="Due date (optional)"
          name="dueDate"
          type="date"
          value={values?.dueDate?.slice(0, 10)}
        />
        <Field
          label="Estimated effort in hours (optional)"
          name="estimatedHours"
          value={values?.estimatedHours}
          type="number"
          min={0.01}
          max={10000}
          step={0.01}
        />
        <Choice
          label="Milestone (optional)"
          name="milestoneId"
          value={values?.milestoneId ?? ""}
          required={false}
        >
          <option value="">No milestone</option>
          {milestones
            .filter((m) => m.status === "planned" || m.status === "in_progress")
            .map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
        </Choice>
        <p className="text-xs leading-5 text-muted-foreground sm:col-span-2">
          Estimates describe planned effort. They do not record time worked.
        </p>
        <div className="sm:col-span-2">
          <Button type="submit">{pending ? "Saving…" : button}</Button>
        </div>
      </fieldset>
    </form>
  );
}
