import { getDatabase } from "@/lib/db";
import { saveTaskPlan } from "@/lib/task-plans";
import {
  privateJson,
  accountFailure,
  checkMutationOrigin,
} from "@/lib/account-http";
export async function POST(request: Request) {
  try {
    checkMutationOrigin(request);
    return privateJson(
      await saveTaskPlan(getDatabase(), request.headers, await request.json()),
    );
  } catch (error) {
    return accountFailure(error);
  }
}
