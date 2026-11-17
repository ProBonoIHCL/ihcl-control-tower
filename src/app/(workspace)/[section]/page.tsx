import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth-session";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import { hasPermission } from "@/lib/roles";
import { getDatabase } from "@/lib/db";
import { listTeams } from "@/lib/directory";
import { TeamDirectory } from "@/components/team-directory";

const pages = { team: "Team", settings: "Settings" } as const;

export const dynamicParams = false;
export function generateStaticParams() {
  return Object.keys(pages).map((section) => ({ section }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ section: string }>;
}): Promise<Metadata> {
  const { section } = await params;
  return { title: pages[section as keyof typeof pages] ?? "Page not found" };
}

export default async function SectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (!(section in pages)) notFound();
  const user = await requireUser();
  if (section === "team")
    return (
      <>
        <PageHeader
          title="Team"
          description={
            hasPermission(user, "directory:all")
              ? "All teams in the department."
              : "Your teams and their members."
          }
        />
        {hasPermission(user, "teams:manage") && (
          <Button asChild className="mb-5">
            <Link href="/settings/teams">Manage teams</Link>
          </Button>
        )}
        <TeamDirectory teams={await listTeams(getDatabase(), user)} />
      </>
    );
  return (
    <>
      <PageHeader title="Settings" />
      <div className="rounded-xl border border-border bg-white p-6">
        <h2 className="text-lg font-semibold">Your account</h2>
        <p className="mt-2 break-words text-sm text-muted-foreground">
          {user.name} · {user.email}
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Button asChild variant="outline">
            <Link href="/settings/profile">My profile</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/settings/password">Change password</Link>
          </Button>
          {hasPermission(user, "accounts:manage") && (
            <Button asChild variant="outline">
              <Link href="/settings/users">Manage users</Link>
            </Button>
          )}
          {hasPermission(user, "teams:manage") && (
            <Button asChild variant="outline">
              <Link href="/settings/teams">Manage teams</Link>
            </Button>
          )}
          {hasPermission(user, "activity:read") && (
            <Button asChild variant="outline">
              <Link href="/settings/activity">Administrative activity</Link>
            </Button>
          )}
        </div>
      </div>
    </>
  );
}
