"use client";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PasswordField } from "@/components/password-field";

type UserRow = {
  id: string;
  name: string;
  email: string;
  role: string;
  banned: boolean;
};

export function UserAdministration({
  currentId,
  initialUsers,
  initialHasMore,
}: {
  currentId: string;
  initialUsers: UserRow[];
  initialHasMore: boolean;
}) {
  const [users, setUsers] = useState<UserRow[]>(initialUsers);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [resetId, setResetId] = useState<string | null>(null);
  async function load(pageNumber = page) {
    setLoading(true);
    try {
      const response = await fetch(`/api/users?page=${pageNumber}`, {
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
                    <Badge>
                      {user.role === "admin" ? "Administrator" : "User"}
                    </Badge>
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
