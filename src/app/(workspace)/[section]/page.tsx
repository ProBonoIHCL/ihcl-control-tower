import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth-session";
import { Button } from "@/components/ui/button";
import { notFound } from "next/navigation";
import { sections } from "@/lib/navigation";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";

export const dynamicParams = false;
export function generateStaticParams() {
  return sections
    .filter((section) => section.href !== "/")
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
      {section === "settings" ? (
        <div className="rounded-xl border border-border bg-white p-6">
          <h2 className="text-lg font-semibold">Your account</h2>
          <p className="mt-2 break-words text-sm text-muted-foreground">
            {user.name} · {user.email}
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Button asChild variant="outline">
              <Link href="/settings/password">Change password</Link>
            </Button>
            {user.role === "admin" && (
              <Button asChild>
                <Link href="/settings/users">Manage user accounts</Link>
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
      <p className="my-6 text-center text-xs text-muted-foreground">
        You are viewing the Milestone 01 application shell.
      </p>
    </>
  );
}
