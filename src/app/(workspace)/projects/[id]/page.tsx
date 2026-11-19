import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth-session";
import { getDatabase } from "@/lib/db";
import { getProject } from "@/lib/projects";
import { AccountError } from "@/lib/access-error";
import { ProjectDetail } from "@/components/project-detail";
import { ProjectTasks } from "@/components/project-tasks";
import { listTasks, taskQuery } from "@/lib/tasks";
export const metadata = { title: "Project" };
export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireUser();
  let data;
  let tasks;
  try {
    const id = (await params).id;
    const query = await searchParams;
    const requestHeaders = await headers();
    [data, tasks] = await Promise.all([
      getProject(
        getDatabase(),
        requestHeaders,
        id,
        Number(query.historyPage) || 1,
      ),
      listTasks(getDatabase(), requestHeaders, id, taskQuery(query)),
    ]);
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
      <ProjectDetail
        data={data}
        tasks={<ProjectTasks key="project-tasks" data={tasks} />}
      />
    </>
  );
}
