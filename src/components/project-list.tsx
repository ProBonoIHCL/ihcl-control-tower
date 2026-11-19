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
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Person } from "@/components/ui/avatar";
import { CalendarDays, FolderKanban } from "lucide-react";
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
        <details className="mb-6 rounded-xl border border-border bg-white p-5 shadow-[var(--shadow-card)]">
          <summary className="cursor-pointer text-sm font-semibold text-primary">
            Create a project
          </summary>
          <form
            method="post"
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
                <Choice label="Project Manager" name="managerId">
                  <option value="">
                    {data.managers.length
                      ? "Choose a Manager"
                      : "No Managers available"}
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
      <div
        className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3"
        aria-label="Project list"
      >
        {data.projects.length === 0 && (
          <div className="rounded-xl border border-dashed border-border bg-white p-8 md:col-span-2 2xl:col-span-3">
            <h2 className="font-semibold">No projects to show</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {query.q || query.status
                ? "No projects match these filters."
                : data.canCreate
                  ? "Create your first project to get started."
                  : "Projects you are a member of will appear here."}
            </p>
          </div>
        )}
        {data.projects.map((p) => (
          <article
            key={p.id}
            className="relative flex flex-col rounded-xl border border-border bg-white p-5 shadow-[var(--shadow-card)] transition-colors hover:border-primary/40"
          >
            <div className="flex items-start gap-3.5">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                <FolderKanban className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="break-words font-semibold leading-snug">
                  <Link
                    className="after:absolute after:inset-0 after:rounded-xl focus-visible:outline-2 focus-visible:outline-ring"
                    href={`/projects/${p.id}`}
                  >
                    {p.name}
                  </Link>
                </h2>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <StatusBadge label={statusLabels[p.status]} />
                  {isOverdue(p.targetDate, p.status) && (
                    <Badge tone="red">Overdue</Badge>
                  )}
                </div>
              </div>
            </div>
            <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-border pt-4 text-sm">
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Manager</dt>
                <dd className="mt-1">
                  <Person name={p.manager.name} />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Target</dt>
                <dd className="mt-1 inline-flex items-center gap-1.5">
                  <CalendarDays
                    className="size-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                  {formatCalendarDate(p.targetDate)}
                </dd>
              </div>
            </dl>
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
