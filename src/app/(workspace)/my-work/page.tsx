import Link from "next/link";
import { headers } from "next/headers";
import { requireUser } from "@/lib/auth-session";
import { getDatabase } from "@/lib/db";
import { myWork } from "@/lib/my-work";
import { MyWorkList } from "@/components/my-work-list";
import { PageHeader } from "@/components/page-header";
export const metadata = { title: "My Work" };
export default async function MyWork({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const data = await myWork(getDatabase(), await headers(), await searchParams);
  return (
    <>
      <PageHeader
        eyebrow="Workspace"
        title="My Work"
        description="Acknowledge assignments, continue your work and review submissions."
      />
      <MyWorkList data={data} />
      <Link
        className="mt-6 inline-block text-sm text-primary underline underline-offset-4"
        href="/"
      >
        Back to home
      </Link>
    </>
  );
}
