import { getDatabase } from "@/lib/db";
import { personalWorkTime } from "@/lib/work-session-data";
import { privateJson, accountFailure } from "@/lib/account-http";
export async function GET(request: Request) {
  try {
    return privateJson(
      await personalWorkTime(
        getDatabase(),
        request.headers,
        Number(new URL(request.url).searchParams.get("page")) || 1,
      ),
    );
  } catch (error) {
    return accountFailure(error);
  }
}
