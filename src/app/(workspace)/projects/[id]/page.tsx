import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth-session";
import { getDatabase } from "@/lib/db";
import { getProject } from "@/lib/projects";
import { AccountError } from "@/lib/access-error";
import { ProjectDetail } from "@/components/project-detail";
export const metadata = { title: "Project" };
export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ historyPage?: string }>;
}) {
  await requireUser();
  let data;
  try {
    data = await getProject(
      getDatabase(),
      await headers(),
      (await params).id,
      Number((await searchParams).historyPage) || 1,
    );
  } catch (error) {
    if (error instanceof AccountError && error.status === 404) notFound();
    throw error;
  }
  return (
    <>
      <Link
        className="mb-5 inline-block text-sm text-primary underline underline-offset-4"
        href="/projects"
      >
        Back to projects
      </Link>
      <ProjectDetail data={data} />
    </>
  );
}
