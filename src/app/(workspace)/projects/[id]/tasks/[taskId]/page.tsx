import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth-session";
import { getDatabase } from "@/lib/db";
import { getTask } from "@/lib/tasks";
import { AccountError } from "@/lib/access-error";
import { TaskDetail } from "@/components/task-detail";
export const metadata = { title: "Task" };
export default async function TaskPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; taskId: string }>;
  searchParams: Promise<{
    historyPage?: string;
    submissionPage?: string;
    timePage?: string;
    blockerPage?: string;
  }>;
}) {
  await requireUser();
  const { id, taskId } = await params;
  let data;
  try {
    data = await getTask(
      getDatabase(),
      await headers(),
      id,
      taskId,
      Number((await searchParams).historyPage) || 1,
      Number((await searchParams).submissionPage) || 1,
      Number((await searchParams).timePage) || 1,
      Number((await searchParams).blockerPage) || 1,
    );
  } catch (error) {
    if (error instanceof AccountError && error.status === 404) notFound();
    throw error;
  }
  return <TaskDetail key={taskId} data={data} />;
}
