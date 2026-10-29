import { getDatabase } from "@/lib/db";
import { administerAccount } from "@/lib/account-admin";
import { authorizeRequest } from "@/lib/authorization";
import { listAdminUsers } from "@/lib/directory";
import {
  checkMutationOrigin,
  accountFailure,
  privateJson,
} from "@/lib/account-http";

export async function GET(request: Request) {
  try {
    await authorizeRequest(getDatabase(), request.headers, "accounts:manage");
    return privateJson(
      await listAdminUsers(getDatabase(), new URL(request.url).searchParams),
    );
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
