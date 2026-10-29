import Link from "next/link";
import { headers } from "next/headers";
import { requireUser } from "@/lib/auth-session";
import { getDatabase } from "@/lib/db";
import { pendingAssignments } from "@/lib/assignments";
import { PendingAssignments } from "@/components/pending-assignments";
import { PageHeader } from "@/components/page-header";
export const metadata = { title: "My Work" };
export default async function MyWork({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  await requireUser();
  const data = await pendingAssignments(
    getDatabase(),
    await headers(),
    Number((await searchParams).page) || 1,
  );
  return (
    <>
      <PageHeader
        eyebrow="Workspace"
        title="My Work"
        description="Acknowledge the assignments that need your next action."
      />
      <PendingAssignments data={data} />
      <Link
        className="mt-6 inline-block text-sm text-primary underline underline-offset-4"
        href="/"
      >
        Back to home
      </Link>
    </>
  );
}
