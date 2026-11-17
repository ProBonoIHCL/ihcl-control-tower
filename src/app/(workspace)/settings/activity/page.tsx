import Link from "next/link";
import { requirePagePermission } from "@/lib/auth-session";
import { getDatabase } from "@/lib/db";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { roleLabels, type ApplicationRole } from "@/lib/roles";
export const metadata = { title: "Administrative activity" };
const labels = {
  team_created: "Created team",
  team_updated: "Updated team",
  team_deactivated: "Deactivated team",
  team_reactivated: "Reactivated team",
  member_added: "Added member",
  member_removed: "Removed member",
  role_changed: "Changed role",
};
export default async function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  await requirePagePermission("activity:read");
  const page = Math.max(
    1,
    Math.min(100000, Math.floor(Number((await searchParams).page) || 1)),
  );
  const rows = await getDatabase().adminActivity.findMany({
    where: { projectId: null },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * 25,
    take: 26,
    include: {
      actor: { select: { name: true } },
      team: { select: { name: true } },
      subjectUser: { select: { name: true } },
    },
  });
  return (
    <>
      <PageHeader
        title="Administrative activity"
        description="Team, membership and role changes."
      />
      <div className="space-y-3">
        {rows.length === 0 && (
          <p className="rounded-xl border border-border bg-white p-6 text-sm text-muted-foreground">
            No administrative changes recorded.
          </p>
        )}
        {rows.slice(0, 25).map((row) => {
          const details = row.details as Record<string, unknown>;
          return (
            <article
              key={row.id}
              className="rounded-xl border border-border bg-white p-5 shadow-[var(--shadow-card)]"
            >
              <h2 className="break-words text-sm font-semibold">
                {labels[row.action as keyof typeof labels]}
                {row.team ? ` · ${row.team.name}` : ""}
                {row.subjectUser ? ` · ${row.subjectUser.name}` : ""}
              </h2>
              <p className="mt-2 text-xs text-muted-foreground">
                By {row.actor.name} ·{" "}
                <time dateTime={row.createdAt.toISOString()}>
                  {row.createdAt.toLocaleString("en-IN", {
                    timeZone: "Asia/Kolkata",
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}{" "}
                  IST
                </time>
              </p>
              {row.action === "role_changed" && (
                <p className="mt-3 text-xs text-muted-foreground">
                  {roleLabels[details.previousRole as ApplicationRole]} →{" "}
                  {roleLabels[details.role as ApplicationRole]}
                </p>
              )}
              {typeof details.previousName === "string" &&
                details.previousName !== details.name && (
                  <p className="mt-3 break-words text-xs text-muted-foreground">
                    Renamed from {details.previousName} to{" "}
                    {String(details.name)}.
                  </p>
                )}
            </article>
          );
        })}
      </div>
      <div className="mt-5 flex justify-between gap-3">
        {page > 1 ? (
          <Button asChild variant="outline">
            <Link href={`/settings/activity?page=${page - 1}`}>Previous</Link>
          </Button>
        ) : (
          <span />
        )}
        {rows.length > 25 && (
          <Button asChild variant="outline">
            <Link href={`/settings/activity?page=${page + 1}`}>Next</Link>
          </Button>
        )}
      </div>
    </>
  );
}
