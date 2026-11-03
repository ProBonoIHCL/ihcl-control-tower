import { getDatabase } from "@/lib/db";
import { getTask, saveTask } from "@/lib/tasks";
import {
  privateJson,
  accountFailure,
  checkMutationOrigin,
} from "@/lib/account-http";
type Context = { params: Promise<{ id: string; taskId: string }> };
export async function GET(request: Request, { params }: Context) {
  try {
    const { id, taskId } = await params;
    return privateJson(
      await getTask(
        getDatabase(),
        request.headers,
        id,
        taskId,
        Number(new URL(request.url).searchParams.get("historyPage")) || 1,
        Number(new URL(request.url).searchParams.get("submissionPage")) || 1,
        Number(new URL(request.url).searchParams.get("timePage")) || 1,
        Number(new URL(request.url).searchParams.get("blockerPage")) || 1,
      ),
    );
  } catch (error) {
    return accountFailure(error);
  }
}
export async function POST(request: Request, { params }: Context) {
  try {
    checkMutationOrigin(request);
    const { id, taskId } = await params;
    return privateJson(
      await saveTask(
        getDatabase(),
        request.headers,
        id,
        await request.json(),
        taskId,
      ),
    );
  } catch (error) {
    return accountFailure(error);
  }
}
