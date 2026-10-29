import { getDatabase } from "@/lib/db";
import { changeAssignment } from "@/lib/assignments";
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
      await changeAssignment(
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
