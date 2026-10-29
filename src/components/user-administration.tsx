"use client";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PasswordField } from "@/components/password-field";
import { Select } from "@/components/ui/select";
import { applicationRoles, primaryRole, roleLabels } from "@/lib/roles";
import type { AdminUserRow } from "@/lib/directory";
import { EmergencyDisable } from "./emergency-disable";

export function UserAdministration({
  currentId,
  initialUsers,
  initialHasMore,
  teams,
  managers,
}: {
  currentId: string;
  initialUsers: AdminUserRow[];
  initialHasMore: boolean;
  teams: { id: string; name: string; active: boolean }[];
  managers: { id: string; name: string }[];
}) {
  const [users, setUsers] = useState<AdminUserRow[]>(initialUsers);
  const [roleFilter, setRoleFilter] = useState("");
  const [teamFilter, setTeamFilter] = useState("");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [resetId, setResetId] = useState<string | null>(null);
  async function load(pageNumber = page) {
    setLoading(true);
    try {
      const search = new URLSearchParams({
        page: String(pageNumber),
        role: roleFilter,
        team: teamFilter,
      });
      const response = await fetch(`/api/users?${search}`, {
        cache: "no-store",
      });
      if (response.status === 401) {
        window.location.replace("/login");
        return;
      }
      if (!response.ok) throw new Error();
      const data = await response.json();
      setUsers(data.users);
      setHasMore(data.hasMore);
      setPage(pageNumber);
    } catch {
      setMessage("Unable to load accounts. Refresh the page to try again.");
    }
    setLoading(false);
  }
  async function save(url: string, body: unknown) {
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (response.status === 401) {
        window.location.replace("/login");
        return false;
      }
      const result = await response.json();
      if (!response.ok) {
        setMessage(result.error ?? "Unable to save account.");
        return false;
      }
      await load();
      return true;
    } catch {
      setMessage("Unable to save account. Try again shortly.");
      return false;
    } finally {
      setPending(false);
    }
  }
  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (
      await save("/api/users", {
        name: data.get("name"),
        email: data.get("email"),
        password: data.get("initialPassword"),
      })
    ) {
      form.reset();
      setMessage(
        "Account created. Share the initial password through your approved private channel and ask the user to change it after signing in.",
      );
    }
  }
  async function reset(event: React.FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const form = event.currentTarget;
    if (
      await save(`/api/users/${id}`, {
        action: "reset-password",
        password: new FormData(form).get(`reset-${id}`),
      })
    ) {
      form.reset();
      setResetId(null);
      setMessage(
        "Password reset. All sessions were revoked. Share the replacement password privately.",
      );
    }
  }
  return (
    <div className="space-y-6">
      <details className="rounded-xl border border-border bg-white p-6">
        <summary className="min-h-11 cursor-pointer content-center rounded-md text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring">
          Create user account
        </summary>
        <form
          onSubmit={create}
          className="mt-5 max-w-md space-y-5"
          aria-label="Create user account"
        >
          <div>
            <label htmlFor="name" className="mb-2 block text-sm font-medium">
              Full name
            </label>
            <Input
              id="name"
              name="name"
              autoComplete="off"
              maxLength={100}
              required
            />
          </div>
          <div>
            <label htmlFor="email" className="mb-2 block text-sm font-medium">
              Email
            </label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="off"
              maxLength={254}
              required
            />
          </div>
          <PasswordField id="initialPassword" label="Initial password" />
          <p className="text-xs leading-6 text-muted-foreground">
            Use a unique 12–128 character password. Share it only through an
            approved private channel. Passwords are cleared from this form after
            saving.
          </p>
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Create account"}
          </Button>
        </form>
      </details>
      {message && (
        <p
          role="status"
          className="rounded-lg border border-border bg-white p-4 text-sm leading-6"
        >
          {message}
        </p>
      )}
      <form
        aria-label="Filter users"
        onSubmit={(event) => {
          event.preventDefault();
          void load(1);
        }}
        className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-white p-5"
      >
        <div className="min-w-40 flex-1">
          <label
            htmlFor="roleFilter"
            className="mb-2 block text-xs font-medium"
          >
            Filter by role
          </label>
          <Select
            id="roleFilter"
            value={roleFilter}
            onChange={(event) => setRoleFilter(event.target.value)}
          >
            <option value="">All roles</option>
            {applicationRoles.map((role) => (
              <option key={role} value={role}>
                {roleLabels[role]}
              </option>
            ))}
          </Select>
        </div>
        <div className="min-w-40 flex-1">
          <label
            htmlFor="teamFilter"
            className="mb-2 block text-xs font-medium"
          >
            Filter by team
          </label>
          <Select
            id="teamFilter"
            value={teamFilter}
            onChange={(event) => setTeamFilter(event.target.value)}
          >
            <option value="">All teams</option>
            {teams.map((team) => (
              <option key={team.id} value={team.id}>
                {team.name}
                {team.active ? "" : " (inactive)"}
              </option>
            ))}
          </Select>
        </div>
        <Button type="submit" variant="outline" disabled={pending || loading}>
          Apply filters
        </Button>
      </form>
      <section aria-label="User accounts" className="space-y-3">
        {loading ? (
          <p role="status" className="p-4 text-sm text-muted-foreground">
            Loading accounts…
          </p>
        ) : (
          users.map((user) => (
            <article
              key={user.id}
              className="rounded-xl border border-border bg-white p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0">
                  <h2 className="break-words text-sm font-semibold">
                    {user.name}
                    {user.id === currentId ? " (you)" : ""}
                  </h2>
                  <p className="mt-1 break-all text-xs text-muted-foreground">
                    {user.email}
                  </p>
                  <div className="mt-3 flex gap-2">
                    <Badge>{roleLabels[primaryRole(user)]}</Badge>
                    <Badge>{user.banned ? "Disabled" : "Active"}</Badge>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    disabled={pending || user.id === currentId}
                    aria-label={`${user.banned ? "Reactivate" : "Disable"} account for ${user.email}`}
                    onClick={async () => {
                      if (
                        !user.banned &&
                        !window.confirm(
                          `Disable ${user.name}? All their sessions will be revoked.`,
                        )
                      )
                        return;
                      if (
                        await save(`/api/users/${user.id}`, {
                          action: user.banned ? "reactivate" : "disable",
                        })
                      )
                        setMessage(
                          user.banned
                            ? "Account reactivated."
                            : "Account disabled. All sessions were revoked.",
                        );
                    }}
                  >
                    {user.banned ? "Reactivate" : "Disable"} account
                  </Button>
                  <Button
                    variant="outline"
                    disabled={pending}
                    aria-label={`Reset password for ${user.email}`}
                    onClick={() =>
                      setResetId(resetId === user.id ? null : user.id)
                    }
                  >
                    Reset password
                  </Button>
                </div>
              </div>
              <div className="mt-5 grid gap-5 border-t border-border pt-5 md:grid-cols-2">
                <form
                  aria-label={`Update role for ${user.email}`}
                  className="space-y-3"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    const role = new FormData(event.currentTarget).get("role");
                    if (await save(`/api/users/${user.id}/role`, { role })) {
                      if (user.id === currentId)
                        window.location.replace("/settings/profile");
                      else setMessage("Role updated.");
                    }
                  }}
                >
                  <label
                    htmlFor={`role-${user.id}`}
                    className="block text-xs font-medium"
                  >
                    Operational role
                  </label>
                  <Select
                    key={primaryRole(user)}
                    id={`role-${user.id}`}
                    name="role"
                    defaultValue={primaryRole(user)}
                    disabled={pending}
                  >
                    {applicationRoles.map((role) => (
                      <option key={role} value={role}>
                        {roleLabels[role]}
                      </option>
                    ))}
                  </Select>
                  <Button variant="outline" type="submit" disabled={pending}>
                    Save role
                  </Button>
                </form>
                <div className="space-y-3">
                  <p className="text-xs font-medium">Team memberships</p>
                  {user.memberships.length === 0 && (
                    <p className="text-xs text-muted-foreground">
                      No team memberships.
                    </p>
                  )}
                  <ul className="space-y-2">
                    {user.memberships.map(({ team }) => (
                      <li
                        key={team.id}
                        className="flex items-center justify-between gap-3 text-xs"
                      >
                        <span className="min-w-0 break-words">
                          {team.name}
                          {team.active ? "" : " (inactive)"}
                        </span>
                        <Button
                          variant="ghost"
                          disabled={pending}
                          aria-label={`Remove ${user.email} from ${team.name}`}
                          onClick={async () => {
                            if (
                              await save(`/api/teams/${team.id}/members`, {
                                action: "remove",
                                userId: user.id,
                              })
                            )
                              setMessage("Membership removed.");
                          }}
                        >
                          Remove
                        </Button>
                      </li>
                    ))}
                  </ul>
                  <form
                    aria-label={`Add team for ${user.email}`}
                    className="flex flex-wrap gap-2"
                    onSubmit={async (event) => {
                      event.preventDefault();
                      const teamId = new FormData(event.currentTarget).get(
                        "teamId",
                      );
                      if (
                        await save(`/api/teams/${teamId}/members`, {
                          action: "add",
                          userId: user.id,
                        })
                      )
                        setMessage("Membership added.");
                    }}
                  >
                    <label htmlFor={`team-${user.id}`} className="sr-only">
                      Add team for {user.email}
                    </label>
                    <Select
                      id={`team-${user.id}`}
                      name="teamId"
                      className="min-w-36 flex-1"
                      defaultValue=""
                      required
                      disabled={pending || user.banned}
                    >
                      <option value="" disabled>
                        Select an active team
                      </option>
                      {teams
                        .filter(
                          (team) =>
                            team.active &&
                            !user.memberships.some(
                              (membership) => membership.team.id === team.id,
                            ),
                        )
                        .map((team) => (
                          <option key={team.id} value={team.id}>
                            {team.name}
                          </option>
                        ))}
                    </Select>
                    <Button
                      type="submit"
                      variant="outline"
                      disabled={pending || user.banned}
                    >
                      Add team
                    </Button>
                  </form>
                </div>
              </div>
              {!user.banned && user.id !== currentId && (
                <EmergencyDisable
                  userId={user.id}
                  email={user.email}
                  managers={managers}
                  pending={pending}
                  onSave={async (input) => {
                    if (await save(`/api/users/${user.id}`, input))
                      setMessage(
                        "Account emergency disabled. All sessions were revoked and responsibilities returned to project management.",
                      );
                  }}
                />
              )}
              {resetId === user.id && (
                <form
                  onSubmit={(event) => void reset(event, user.id)}
                  className="mt-6 max-w-md space-y-4 border-t border-border pt-5"
                  aria-label={`Reset password for ${user.email}`}
                >
                  <PasswordField
                    id={`reset-${user.id}`}
                    label="Replacement password"
                  />
                  <p className="text-xs leading-6 text-muted-foreground">
                    This revokes every session, including your current session
                    if you reset your own password. Share the new credential
                    privately.
                  </p>
                  <div className="flex gap-3">
                    <Button type="submit" disabled={pending}>
                      Save replacement password
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setResetId(null)}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              )}
            </article>
          ))
        )}
      </section>
      {!loading && users.length === 0 && (
        <p className="rounded-xl border border-border bg-white p-6 text-sm text-muted-foreground">
          No accounts match these filters.
        </p>
      )}
      <div className="flex items-center justify-between gap-3">
        <Button
          variant="outline"
          disabled={page === 1 || loading || pending}
          onClick={() => void load(page - 1)}
        >
          Previous
        </Button>
        <span className="text-xs text-muted-foreground">Page {page}</span>
        <Button
          variant="outline"
          disabled={!hasMore || loading || pending}
          onClick={() => void load(page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
