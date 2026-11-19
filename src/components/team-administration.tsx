"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { TeamRow } from "@/lib/directory";

export function TeamAdministration({
  teams,
  accounts,
}: {
  teams: TeamRow[];
  accounts: { id: string; name: string; email: string; banned: boolean }[];
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function save(path: string, body: unknown) {
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (response.status === 401) {
        window.location.replace("/login");
        return false;
      }
      if (response.status === 403) {
        window.location.replace("/settings");
        return false;
      }
      const result = await response.json();
      if (!response.ok) {
        setMessage(result.error ?? "Unable to save changes.");
        return false;
      }
      router.refresh();
      return true;
    } catch {
      setMessage("Unable to save changes. Try again.");
      return false;
    } finally {
      setPending(false);
    }
  }
  async function submitTeam(
    event: React.FormEvent<HTMLFormElement>,
    team?: TeamRow,
  ) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    if (
      await save(team ? `/api/teams/${team.id}` : "/api/teams", {
        name: values.get("name"),
        description: values.get("description"),
        active: team ? values.get("active") === "true" : true,
      })
    ) {
      if (!team) form.reset();
      setMessage(team ? "Team updated." : "Team created.");
    }
  }
  function fields(team?: TeamRow) {
    const suffix = team?.id ?? "new";
    return (
      <>
        <div>
          <label
            className="mb-2 block text-sm font-medium"
            htmlFor={`name-${suffix}`}
          >
            Team name
          </label>
          <Input
            key={team?.name}
            id={`name-${suffix}`}
            name="name"
            defaultValue={team?.name ?? ""}
            maxLength={80}
            required
          />
        </div>
        <div>
          <label
            className="mb-2 block text-sm font-medium"
            htmlFor={`description-${suffix}`}
          >
            Description (optional)
          </label>
          <textarea
            key={team?.description}
            id={`description-${suffix}`}
            name="description"
            defaultValue={team?.description ?? ""}
            maxLength={1000}
            rows={3}
            className="w-full rounded-lg border border-border bg-white p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        {team && (
          <div>
            <label
              className="mb-2 block text-sm font-medium"
              htmlFor={`active-${suffix}`}
            >
              Team status
            </label>
            <Select
              key={String(team.active)}
              id={`active-${suffix}`}
              name="active"
              defaultValue={String(team.active)}
            >
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </Select>
          </div>
        )}
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : team ? "Save team" : "Create team"}
        </Button>
      </>
    );
  }
  return (
    <div className="space-y-5">
      <details className="rounded-xl border border-border bg-white p-6">
        <summary className="min-h-11 cursor-pointer content-center rounded-md text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring">
          Create a team
        </summary>
        <form
          method="post"
          className="mt-5 max-w-xl space-y-5"
          aria-label="Create team"
          onSubmit={(event) => void submitTeam(event)}
        >
          {fields()}
        </form>
      </details>
      {message && (
        <p
          role="status"
          className="rounded-lg border border-border bg-white p-4 text-sm"
        >
          {message}
        </p>
      )}
      {teams.length === 0 && (
        <p className="rounded-xl border border-border bg-white p-6 text-sm text-muted-foreground">
          No teams have been created.
        </p>
      )}
      {teams.map((team) => (
        <article
          key={team.id}
          className="rounded-xl border border-border bg-white p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="break-words text-lg font-semibold">{team.name}</h2>
            <Badge>{team.active ? "Active" : "Inactive"}</Badge>
          </div>
          {team.description && (
            <p className="mt-3 whitespace-pre-wrap break-words text-sm text-muted-foreground">
              {team.description}
            </p>
          )}
          <details className="mt-4">
            <summary className="min-h-11 cursor-pointer content-center rounded-md text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring">
              Edit {team.name}
            </summary>
            <form
              method="post"
              aria-label={`Edit ${team.name}`}
              className="mt-4 max-w-xl space-y-5"
              onSubmit={(event) => void submitTeam(event, team)}
            >
              {fields(team)}
            </form>
          </details>
          <h3 className="mt-5 text-sm font-semibold">Members</h3>
          <ul className="mt-2 divide-y divide-border">
            {team.members.map(({ user }) => (
              <li
                key={user.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <span className="break-words text-sm">{user.name}</span>
                <Button
                  variant="ghost"
                  aria-label={`Remove ${user.name} from ${team.name}`}
                  disabled={pending}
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
          {team.members.length === 0 && (
            <p className="mt-2 text-xs text-muted-foreground">
              No members assigned.
            </p>
          )}
          <form
            method="post"
            aria-label={`Add member to ${team.name}`}
            className="mt-4 flex flex-wrap gap-3"
            onSubmit={async (event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const userId = new FormData(form).get("userId");
              if (
                await save(`/api/teams/${team.id}/members`, {
                  action: "add",
                  userId,
                })
              ) {
                form.reset();
                setMessage("Membership added.");
              }
            }}
          >
            <label htmlFor={`member-${team.id}`} className="sr-only">
              Add member to {team.name}
            </label>
            <Select
              id={`member-${team.id}`}
              name="userId"
              className="min-w-40 flex-1"
              defaultValue=""
              required
              disabled={pending || !team.active}
            >
              <option value="" disabled>
                Select an active user
              </option>
              {accounts
                .filter(
                  (user) =>
                    !user.banned &&
                    !team.members.some((member) => member.user.id === user.id),
                )
                .map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name} ({user.email})
                  </option>
                ))}
            </Select>
            <Button
              type="submit"
              variant="outline"
              disabled={pending || !team.active}
            >
              Add member
            </Button>
          </form>
          {!team.active && (
            <p className="mt-3 text-xs text-muted-foreground">
              Reactivate this team to add members.
            </p>
          )}
        </article>
      ))}
    </div>
  );
}
