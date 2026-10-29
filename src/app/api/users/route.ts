import { getDatabase } from "@/lib/db";
import { getAuth } from "@/lib/auth";
import { administerAccount, AccountError } from "@/lib/account-admin";
import {
  checkMutationOrigin,
  accountFailure,
  privateJson,
} from "@/lib/account-http";

export async function GET(request: Request) {
  try {
    const session = await getAuth().api.getSession({
      headers: request.headers,
      query: { disableCookieCache: true },
    });
    if (!session || session.user.banned)
      throw new AccountError(401, "Sign in to continue.");
    if (session.user.role !== "admin")
      throw new AccountError(403, "Administrator access required.");
    const page = Math.max(
      1,
      Math.min(
        100000,
        Number(new URL(request.url).searchParams.get("page")) || 1,
      ),
    );
    const users = await getDatabase().user.findMany({
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      skip: (Math.floor(page) - 1) * 25,
      take: 26,
      select: { id: true, name: true, email: true, role: true, banned: true },
    });
    return privateJson({
      users: users.slice(0, 25),
      hasMore: users.length > 25,
    });
  } catch (error) {
    return accountFailure(error);
  }
}

export async function POST(request: Request) {
  try {
    checkMutationOrigin(request);
    const result = await administerAccount(getDatabase(), request.headers, {
      kind: "create",
      input: await request.json(),
    });
    return privateJson(result, 201);
  } catch (error) {
    return accountFailure(error);
  }
}
