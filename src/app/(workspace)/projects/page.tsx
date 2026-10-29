import { headers } from "next/headers";
import { Suspense } from "react";
import LoadingState from "@/components/loading-state";
import { requireUser } from "@/lib/auth-session";
import { getDatabase } from "@/lib/db";
import { listProjects } from "@/lib/projects";
import { ProjectListView } from "@/components/project-list";
import { PageHeader } from "@/components/page-header";
export const metadata = { title: "Projects" };
export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  await requireUser();
  const raw = await searchParams;
  const query = {
    q: typeof raw.q === "string" ? raw.q : "",
    status: typeof raw.status === "string" ? raw.status : "",
    page: typeof raw.page === "string" ? raw.page : "1",
  };
  return (
    <>
      <PageHeader
        eyebrow="Workspace"
        title="Projects"
        description="Projects, people and delivery checkpoints for S&S."
      />
      <Suspense fallback={<LoadingState />}>
        <ProjectContent query={query} />
      </Suspense>
    </>
  );
}
async function ProjectContent({
  query,
}: {
  query: { q?: string; status?: string; page?: string };
}) {
  const data = await listProjects(getDatabase(), await headers(), query);
  return <ProjectListView data={data} query={query} />;
}
