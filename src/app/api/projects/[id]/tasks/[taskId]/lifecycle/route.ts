import { getDatabase } from "@/lib/db";
import { changeLifecycle } from "@/lib/task-lifecycle";
import {
  checkMutationOrigin,
  privateJson,
  accountFailure,
} from "@/lib/account-http";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; taskId: string }> },
) {
  try {
    checkMutationOrigin(request);
    const { id, taskId } = await params;
    return privateJson(
      await changeLifecycle(
        getDatabase(),
        request.headers,
        id,
        taskId,
        await request.json(),
      ),
    );
  } catch (error) {
    return accountFailure(error);
  }
}
