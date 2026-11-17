import { getDatabase } from "@/lib/db";
import { changeNotification, listNotifications } from "@/lib/inbox";
import {
  accountFailure,
  checkMutationOrigin,
  privateJson,
} from "@/lib/account-http";
export async function GET(request: Request) {
  try {
    return privateJson(
      await listNotifications(
        getDatabase(),
        request.headers,
        Object.fromEntries(new URL(request.url).searchParams),
      ),
    );
  } catch (error) {
    return accountFailure(error);
  }
}
export async function POST(request: Request) {
  try {
    checkMutationOrigin(request);
    return privateJson(
      await changeNotification(
        getDatabase(),
        request.headers,
        await request.json(),
      ),
    );
  } catch (error) {
    return accountFailure(error);
  }
}
