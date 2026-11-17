"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { DropdownMenu } from "radix-ui";
import { ChevronDown } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { hasPermission, primaryRole, roleLabels } from "@/lib/roles";

export type ShellUser = {
  name: string;
  email: string;
  role: string;
  operationalRole: string;
};

export function AccountMenu({ user }: { user: ShellUser }) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  useEffect(() => {
    const revalidate = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", revalidate);
    return () => window.removeEventListener("pageshow", revalidate);
  }, []);
  async function signOut() {
    setPending(true);
    setError("");
    try {
      const result = await authClient.signOut();
      if (result.error) throw new Error();
      window.location.replace("/login");
    } catch {
      setError("Unable to sign out. Please try again.");
      setPending(false);
    }
  }
  const itemClass =
    "flex min-h-11 cursor-pointer items-center rounded-md px-3 text-sm outline-none focus:bg-muted";
  return (
    <div>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <Button
            variant="ghost"
            aria-label={`Account menu for ${user.name}`}
            className="max-w-56 gap-2.5 px-2"
          >
            <Avatar name={user.name} size="md" />
            <span className="hidden truncate font-semibold sm:inline">
              {user.name}
            </span>
            <ChevronDown
              className="hidden text-muted-foreground sm:block"
              aria-hidden="true"
            />
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={8}
            className="z-50 w-[min(300px,calc(100vw-32px))] rounded-xl border border-border bg-white p-2 shadow-lg"
          >
            <DropdownMenu.Label className="px-3 py-3">
              <span className="block truncate text-sm font-semibold">
                {user.name}
              </span>
              <span className="mt-1 block break-all text-xs text-muted-foreground">
                {user.email}
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">
                {roleLabels[primaryRole(user)]}
              </span>
            </DropdownMenu.Label>
            <DropdownMenu.Separator className="my-1 h-px bg-border" />
            <DropdownMenu.Item asChild className={itemClass}>
              <Link href="/settings/profile">My profile</Link>
            </DropdownMenu.Item>
            <DropdownMenu.Item asChild className={itemClass}>
              <Link href="/settings/password">Change password</Link>
            </DropdownMenu.Item>
            {hasPermission(user, "accounts:manage") && (
              <DropdownMenu.Item asChild className={itemClass}>
                <Link href="/settings/users">Manage users</Link>
              </DropdownMenu.Item>
            )}
            {hasPermission(user, "teams:manage") && (
              <DropdownMenu.Item asChild className={itemClass}>
                <Link href="/settings/teams">Manage teams</Link>
              </DropdownMenu.Item>
            )}
            {hasPermission(user, "activity:read") && (
              <DropdownMenu.Item asChild className={itemClass}>
                <Link href="/settings/activity">Administrative activity</Link>
              </DropdownMenu.Item>
            )}
            <DropdownMenu.Item
              disabled={pending}
              onSelect={(event) => {
                event.preventDefault();
                void signOut();
              }}
              className={itemClass}
            >
              {pending ? "Signing out…" : "Sign out"}
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      {error && (
        <p
          role="alert"
          className="absolute right-4 top-20 rounded-lg border bg-white p-3 text-xs text-red-700"
        >
          {error}
        </p>
      )}
    </div>
  );
}
