import { requireUser } from "@/lib/auth-session";
import { getDatabase } from "@/lib/db";
import { primaryRole, roleLabels } from "@/lib/roles";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
export const metadata = { title: "My profile" };
export default async function ProfilePage() {
  const user = await requireUser();
  const memberships = await getDatabase().teamMembership.findMany({
    where: { userId: user.id },
    orderBy: { team: { name: "asc" } },
    select: { team: { select: { id: true, name: true, active: true } } },
  });
  return (
    <>
      <PageHeader
        title="My profile"
        description="Your account, primary role and teams within the S&S department."
      />
      <section className="rounded-xl border border-border bg-white p-6">
        <dl className="grid gap-6 sm:grid-cols-2">
          <div>
            <dt className="text-xs text-muted-foreground">Name</dt>
            <dd className="mt-2 break-words text-sm font-medium">
              {user.name}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Email</dt>
            <dd className="mt-2 break-all text-sm">{user.email}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Operational role</dt>
            <dd className="mt-2">
              <Badge>{roleLabels[primaryRole(user)]}</Badge>
            </dd>
          </div>
        </dl>
        <h2 className="mt-8 text-lg font-semibold">My teams</h2>
        {memberships.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            You have no team memberships.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {memberships.map(({ team }) => (
              <li
                key={team.id}
                className="flex items-center justify-between gap-3 py-3 text-sm"
              >
                <span className="break-words">{team.name}</span>
                <Badge>{team.active ? "Active" : "Inactive"}</Badge>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
