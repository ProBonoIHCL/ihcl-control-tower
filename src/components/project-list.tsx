"use client";
import Link from "next/link";
import type { ProjectList } from "@/lib/projects";
import {
  projectStatuses,
  statusLabels,
  formatCalendarDate,
  isOverdue,
} from "@/lib/project-rules";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Field,
  Choice,
  projectFormData,
  useProjectSave,
} from "./project-fields";
export function ProjectListView({
  data,
  query,
}: {
  data: ProjectList;
  query: { q?: string; status?: string; page?: string };
}) {
  const { save, pending, feedback } = useProjectSave();
  function pageLink(page: number) {
    return `/projects?${new URLSearchParams({ q: query.q ?? "", status: query.status ?? "", page: String(page) })}`;
  }
  return (
    <>
      {feedback}
      {data.canCreate && (
        <details className="mb-6 rounded-xl border border-border bg-white p-5">
          <summary className="cursor-pointer text-sm font-semibold text-primary">
            Create a project
          </summary>
          <form
            aria-label="Create project"
            className="mt-5 grid gap-4 sm:grid-cols-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const managerId = new FormData(form).get("managerId");
              await save(
                "/api/projects",
                {
                  ...projectFormData(form),
                  ...(managerId ? { managerId } : {}),
                },
                "Project created.",
                true,
              );
            }}
          >
            <fieldset disabled={pending} className="contents">
              <div className="sm:col-span-2">
                <Field label="Project name" name="name" required />
              </div>
              <div className="sm:col-span-2">
                <Field
                  label="Description"
                  name="description"
                  multiline
                  maxLength={5000}
                />
              </div>
              <Field
                label="Start date (optional)"
                name="startDate"
                type="date"
              />
              <Field
                label="Target completion date"
                name="targetDate"
                type="date"
                required
              />
              {data.canChooseManager && (
                <Choice label="Project manager" name="managerId">
                  <option value="">
                    {data.managers.length
                      ? "Choose a Manager"
                      : "No eligible Managers available"}
                  </option>
                  {data.managers.map((m) => (
                    <option value={m.id} key={m.id}>
                      {m.name}
                    </option>
                  ))}
                </Choice>
              )}
              <div className="sm:col-span-2">
                <Button type="submit">
                  {pending ? "Saving…" : "Create project"}
                </Button>
              </div>
            </fieldset>
          </form>
        </details>
      )}
      <form
        aria-label="Filter projects"
        className="mb-6 grid items-end gap-3 sm:grid-cols-[1fr_12rem_auto]"
        action="/projects"
      >
        <Field label="Search projects" name="q" value={query.q} />
        <Choice
          label="Filter by status"
          required={false}
          name="status"
          value={query.status ?? ""}
        >
          <option value="">All statuses</option>
          {projectStatuses.map((s) => (
            <option key={s} value={s}>
              {statusLabels[s]}
            </option>
          ))}
        </Choice>
        <Button variant="outline" type="submit">
          Apply filters
        </Button>
      </form>
      <div className="space-y-3" aria-label="Project list">
        {data.projects.length === 0 && (
          <div className="rounded-xl border border-dashed border-border bg-white p-8">
            <h2 className="font-semibold">No projects to show</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {query.q || query.status
                ? "No accessible projects match these filters."
                : data.canCreate
                  ? "Create a project to define its members and delivery milestones."
                  : "Projects will appear here when you are assigned as a member. Department Heads can view all departmental projects."}
            </p>
          </div>
        )}
        {data.projects.map((p) => (
          <article
            key={p.id}
            className="rounded-xl border border-border bg-white p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="min-w-0 break-words font-semibold">
                <Link
                  className="underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                  href={`/projects/${p.id}`}
                >
                  {p.name}
                </Link>
              </h2>
              <Badge>{statusLabels[p.status]}</Badge>
            </div>
            <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
              <span>Manager: {p.manager.name}</span>
              <span>
                Target: {formatCalendarDate(p.targetDate)}
                {isOverdue(p.targetDate, p.status) ? " · Overdue" : ""}
              </span>
            </div>
          </article>
        ))}
      </div>
      <nav
        aria-label="Project pagination"
        className="mt-5 flex justify-between gap-3"
      >
        {data.page > 1 ? (
          <Button asChild variant="outline">
            <Link href={pageLink(data.page - 1)}>Previous</Link>
          </Button>
        ) : (
          <span />
        )}
        {data.hasNext && (
          <Button asChild variant="outline">
            <Link href={pageLink(data.page + 1)}>Next</Link>
          </Button>
        )}
      </nav>
    </>
  );
}
