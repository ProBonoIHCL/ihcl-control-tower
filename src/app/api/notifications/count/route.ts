import { getDatabase } from "@/lib/db";
import { notificationCount } from "@/lib/inbox";
import { accountFailure, privateJson } from "@/lib/account-http";
export async function GET(request: Request) {
  try {
    return privateJson(await notificationCount(getDatabase(), request.headers));
  } catch (error) {
    return accountFailure(error);
  }
}
