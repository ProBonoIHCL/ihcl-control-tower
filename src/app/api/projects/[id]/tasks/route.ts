import { getDatabase } from "@/lib/db";
import { listTasks, saveTask, taskQuery } from "@/lib/tasks";
import {
  privateJson,
  accountFailure,
  checkMutationOrigin,
} from "@/lib/account-http";
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, { params }: Context) {
  try {
    return privateJson(
      await listTasks(
        getDatabase(),
        request.headers,
        (await params).id,
        taskQuery(Object.fromEntries(new URL(request.url).searchParams)),
      ),
    );
  } catch (error) {
    return accountFailure(error);
  }
}
export async function POST(request: Request, { params }: Context) {
  try {
    checkMutationOrigin(request);
    return privateJson(
      await saveTask(
        getDatabase(),
        request.headers,
        (await params).id,
        await request.json(),
      ),
      201,
    );
  } catch (error) {
    return accountFailure(error);
  }
}
