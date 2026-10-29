import { getDatabase } from "@/lib/db";
import { pendingAssignments } from "@/lib/assignments";
import { privateJson, accountFailure } from "@/lib/account-http";
export async function GET(request: Request) {
  try {
    return privateJson(
      await pendingAssignments(
        getDatabase(),
        request.headers,
        Number(new URL(request.url).searchParams.get("page")) || 1,
      ),
    );
  } catch (error) {
    return accountFailure(error);
  }
}
