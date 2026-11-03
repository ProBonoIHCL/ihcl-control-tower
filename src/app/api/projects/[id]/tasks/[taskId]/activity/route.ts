import { getDatabase } from "@/lib/db";
import { taskActivity } from "@/lib/task-activity";
import { privateJson, accountFailure } from "@/lib/account-http";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; taskId: string }> },
) {
  try {
    const { id, taskId } = await params;
    const query = new URL(request.url).searchParams;
    return privateJson(
      await taskActivity(getDatabase(), request.headers, id, taskId, {
        filter: query.get("filter") ?? undefined,
        page: query.get("page") ?? undefined,
      }),
    );
  } catch (error) {
    return accountFailure(error);
  }
}
