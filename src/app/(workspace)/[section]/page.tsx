import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth-session";
import { Button } from "@/components/ui/button";
import { notFound } from "next/navigation";
import { sections } from "@/lib/navigation";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { hasPermission } from "@/lib/roles";
import { getDatabase } from "@/lib/db";
import { listTeams } from "@/lib/directory";
import { TeamDirectory } from "@/components/team-directory";

export const dynamicParams = false;
export function generateStaticParams() {
  return sections
    .filter(
      (section) =>
        section.href !== "/" &&
        section.href !== "/projects" &&
        section.href !== "/reports" &&
        section.href !== "/my-work",
    )
    .map((section) => ({ section: section.href.slice(1) }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ section: string }>;
}): Promise<Metadata> {
  const { section } = await params;
  return {
    title:
      sections.find((item) => item.href === `/${section}`)?.title ??
      "Page not found",
  };
}

export default async function SectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  const item = sections.find((entry) => entry.href === `/${section}`);
  if (!item || !("empty" in item)) notFound();
  const user = await requireUser();
  return (
    <>
      <PageHeader
        eyebrow="Workspace"
        title={item.title}
        description={item.description}
      />
      {section === "team" ? (
        <>
          <p className="mb-5 text-sm text-muted-foreground">
            {hasPermission(user, "directory:all")
              ? "Department directory. Member contact details remain private."
              : "Your teams and their members. Other teams are not included in your directory."}
          </p>
          {hasPermission(user, "teams:manage") && (
            <Button asChild className="mb-5">
              <Link href="/settings/teams">Manage teams</Link>
            </Button>
          )}
          <TeamDirectory teams={await listTeams(getDatabase(), user)} />
        </>
      ) : section === "settings" ? (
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
              <Button asChild>
                <Link href="/settings/users">Manage user accounts</Link>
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
      ) : (
        <EmptyState
          title={item.empty}
          description={item.detail}
          icon={item.icon}
        />
      )}
      {section !== "team" && section !== "settings" && (
        <p className="my-6 text-center text-xs text-muted-foreground">
          Work management features will become available in subsequent
          milestones.
        </p>
      )}
    </>
  );
}
