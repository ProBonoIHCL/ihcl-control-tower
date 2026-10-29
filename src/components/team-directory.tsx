import { Badge } from "@/components/ui/badge";
import { roleLabels, primaryRole } from "@/lib/roles";
import type { TeamRow } from "@/lib/directory";

export function TeamDirectory({ teams }: { teams: TeamRow[] }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {teams.length === 0 && (
        <p className="rounded-xl border border-border bg-white p-6 text-sm text-muted-foreground">
          No teams are available in your directory yet.
        </p>
      )}
      {teams.map((team) => (
        <article
          key={team.id}
          className="rounded-xl border border-border bg-white p-6"
        >
          <div className="flex items-start justify-between gap-3">
            <h2 className="break-words text-lg font-semibold">{team.name}</h2>
            <Badge>{team.active ? "Active" : "Inactive"}</Badge>
          </div>
          {team.description && (
            <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground">
              {team.description}
            </p>
          )}
          <h3 className="mb-3 mt-6 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Members
          </h3>
          {team.members.length === 0 ? (
            <p className="text-sm text-muted-foreground">No visible members.</p>
          ) : (
            <ul className="divide-y divide-border">
              {team.members.map(({ user }) => (
                <li
                  key={user.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                >
                  <span className="break-words">{user.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {roleLabels[primaryRole(user)]}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </article>
      ))}
    </div>
  );
}
