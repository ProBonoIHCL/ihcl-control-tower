"use client";
import Link from "next/link";
import type { TaskView } from "@/lib/tasks";
import { blockerTypes, blockerTypeLabels } from "@/lib/blocker-rules";
import { organizationTimeZone } from "@/lib/project-rules";
import { Field, Choice, useProjectSave } from "./project-fields";
import { Button } from "./ui/button";
function time(value: string) {
  return (
    new Intl.DateTimeFormat("en-IN", {
      timeZone: organizationTimeZone,
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value)) + " IST"
  );
}
export function ResolveBlocker({
  projectId,
  taskId,
  blockerId,
  version,
  manager = false,
}: {
  projectId: string;
  taskId: string;
  blockerId: string;
  version: number;
  manager?: boolean;
}) {
  const { save, pending, feedback } = useProjectSave();
  return (
    <form
      aria-label="Resolve blocker"
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        await save(
          `/api/projects/${projectId}/tasks/${taskId}/blockers`,
          {
            action: "resolve",
            blockerId,
            version,
            note: f.get("note"),
            ...(manager ? { overrideReason: f.get("overrideReason") } : {}),
          },
          "Blocker resolved. Work timers remain stopped.",
        );
      }}
    >
      {feedback}
      <fieldset disabled={pending} className="space-y-3">
        <Field
          label="Resolution note"
          name="note"
          required
          multiline
          maxLength={3000}
        />
        {manager && (
          <Field
            label="Manager resolution reason"
            name="overrideReason"
            required
            multiline
            maxLength={3000}
          />
        )}
        <Button type="submit">Resolve Blocker</Button>
      </fieldset>
    </form>
  );
}
export function TaskBlockers({ data }: { data: TaskView }) {
  const { task: t, project: p } = data;
  const b = t.blocker;
  const { save, pending, feedback } = useProjectSave();
  return (
    <section
      id="blockers"
      aria-label="Task blockers"
      className="space-y-5 rounded-xl border border-border bg-white p-5 sm:p-6"
    >
      <h2 className="text-lg font-semibold">Blockers</h2>
      {feedback}
      {b ? (
        <div className="space-y-3 rounded-lg bg-accent p-4 text-sm">
          <p className="font-semibold">Blocked · {blockerTypeLabels[b.type]}</p>
          <p className="whitespace-pre-wrap break-words">{b.reason}</p>
          <p>Named resolver: {b.resolver.name}</p>
          <p>Action Required By: {t.actionOwner?.name ?? "Nobody"}</p>
          <p>
            Reported by {b.reportedBy.name} · {time(b.reportedAt)}
          </p>
          {(!b.resolverEligible || !t.assigneeId || !t.reviewerId) && (
            <p>
              Manager action required: resolve unavailable responsibilities
              before work continues.
            </p>
          )}
          <p>
            Recording and submission are unavailable while blocked. Resolving
            this blocker does not start a timer.
          </p>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          No open blocker. Work can continue when its assignment and project are
          eligible.
        </p>
      )}
      {data.canReportBlocker && (
        <details>
          <summary className="cursor-pointer text-sm font-semibold text-primary">
            Report Blocker
          </summary>
          <form
            key={p.version}
            aria-label="Report blocker"
            className="mt-4 space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              await save(
                `/api/projects/${p.id}/tasks/${t.id}/blockers`,
                {
                  action: "report",
                  version: p.version,
                  type: f.get("type"),
                  reason: f.get("reason"),
                  resolverId: f.get("resolverId"),
                },
                "Blocker reported. Any task timer has been stopped.",
              );
            }}
          >
            <fieldset disabled={pending} className="space-y-3">
              <Choice label="Blocker type" name="type">
                {blockerTypes.map((type) => (
                  <option key={type} value={type}>
                    {blockerTypeLabels[type]}
                  </option>
                ))}
              </Choice>
              <Field
                label="Blocker reason"
                name="reason"
                required
                multiline
                maxLength={3000}
              />
              <Choice label="Named resolver" name="resolverId" value="">
                <option value="" disabled>
                  Choose a project member
                </option>
                {data.blockerCandidates.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Choice>
              {!data.blockerCandidates.length && (
                <p className="text-sm">
                  Ask the Manager to add another eligible project member.
                </p>
              )}
              <Button type="submit" disabled={!data.blockerCandidates.length}>
                Report blocker
              </Button>
            </fieldset>
          </form>
        </details>
      )}
      {b && data.canResolveBlocker && (
        <ResolveBlocker
          key={`resolve-${p.version}`}
          projectId={p.id}
          taskId={t.id}
          blockerId={b.id}
          version={p.version}
          manager={data.canManageBlocker}
        />
      )}
      {b && data.canManageBlocker && (
        <details>
          <summary className="cursor-pointer text-sm font-semibold text-primary">
            Reassign resolver
          </summary>
          <form
            key={p.version}
            aria-label="Reassign blocker"
            className="mt-4 space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              await save(
                `/api/projects/${p.id}/tasks/${t.id}/blockers`,
                {
                  action: "reassign",
                  blockerId: b.id,
                  version: p.version,
                  resolverId: f.get("resolverId"),
                  reason: f.get("reason"),
                },
                "Resolver updated.",
              );
            }}
          >
            <fieldset disabled={pending} className="space-y-3">
              <Choice label="New resolver" name="resolverId" value="">
                <option value="" disabled>
                  Choose a project member
                </option>
                {data.blockerCandidates.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Choice>
              <Field
                label="Resolver change reason"
                name="reason"
                required
                multiline
                maxLength={3000}
              />
              <Button type="submit" variant="outline">
                Change resolver
              </Button>
            </fieldset>
          </form>
        </details>
      )}
      <details>
        <summary className="cursor-pointer text-sm font-semibold">
          Blocker history
        </summary>
        <ol className="mt-4 space-y-5">
          {data.blockers.map((h) => (
            <li
              key={h.id}
              className="space-y-2 border-l-2 border-border pl-4 text-sm"
            >
              <p className="font-medium">
                {h.status === "open" ? "Open" : "Resolved"} ·{" "}
                {blockerTypeLabels[h.type]}
              </p>
              <p className="whitespace-pre-wrap break-words">{h.reason}</p>
              <p>
                Reported by {h.reportedBy.name} · {time(h.reportedAt)}
              </p>
              <p>Resolver: {h.resolver.name}</p>
              {h.resolvedBy && h.resolvedAt && (
                <>
                  <p>
                    Resolved by {h.resolvedBy.name} · {time(h.resolvedAt)}
                  </p>
                  <p className="whitespace-pre-wrap break-words">
                    {h.resolutionNote}
                  </p>
                </>
              )}
            </li>
          ))}
        </ol>
        {!data.blockers.length && (
          <p className="mt-3 text-sm">No blockers reported.</p>
        )}
        <p className="mt-4 text-xs text-muted-foreground">
          Resolver changes and Manager overrides are retained in Task history
          below.
        </p>
        <nav
          aria-label="Blocker history pagination"
          className="mt-4 flex justify-between gap-3"
        >
          {data.blockerPage > 1 ? (
            <Link
              className="underline"
              href={`?blockerPage=${data.blockerPage - 1}#blockers`}
            >
              Previous blockers
            </Link>
          ) : (
            <span />
          )}
          {data.hasMoreBlockers && (
            <Link
              className="underline"
              href={`?blockerPage=${data.blockerPage + 1}#blockers`}
            >
              Next blockers
            </Link>
          )}
        </nav>
      </details>
    </section>
  );
}
