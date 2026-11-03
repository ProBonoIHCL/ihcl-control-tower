import { getDatabase } from "@/lib/db";
import { postTaskComment } from "@/lib/task-comments";
import {
  privateJson,
  accountFailure,
  checkMutationOrigin,
} from "@/lib/account-http";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; taskId: string }> },
) {
  try {
    checkMutationOrigin(request);
    const { id, taskId } = await params;
    return privateJson(
      await postTaskComment(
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
