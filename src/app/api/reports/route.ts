import { getDatabase } from "@/lib/db";
import { reports } from "@/lib/reports";
import { privateJson, accountFailure } from "@/lib/account-http";
export async function GET(request: Request) {
  try {
    return privateJson(
      await reports(
        getDatabase(),
        request.headers,
        Object.fromEntries(new URL(request.url).searchParams),
      ),
    );
  } catch (error) {
    return accountFailure(error);
  }
}
