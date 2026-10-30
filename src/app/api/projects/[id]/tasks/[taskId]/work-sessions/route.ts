import { getDatabase } from "@/lib/db";
import { changeWorkSession, ActiveWorkSessionError } from "@/lib/work-sessions";
import { taskWorkTime } from "@/lib/work-session-data";
import {
  checkMutationOrigin,
  privateJson,
  accountFailure,
} from "@/lib/account-http";
type Context = { params: Promise<{ id: string; taskId: string }> };
export async function GET(request: Request, { params }: Context) {
  try {
    const { id, taskId } = await params;
    return privateJson(
      await taskWorkTime(
        getDatabase(),
        request.headers,
        id,
        taskId,
        Number(new URL(request.url).searchParams.get("page")) || 1,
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
      await changeWorkSession(
        getDatabase(),
        request.headers,
        id,
        taskId,
        await request.json(),
      ),
    );
  } catch (error) {
    if (error instanceof ActiveWorkSessionError)
      return privateJson(
        { error: error.message, activeTaskPath: error.activeTaskPath },
        409,
      );
    return accountFailure(error);
  }
}
