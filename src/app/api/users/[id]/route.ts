import { getDatabase } from "@/lib/db";
import { administerAccount } from "@/lib/account-admin";
import {
  checkMutationOrigin,
  accountFailure,
  privateJson,
} from "@/lib/account-http";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    checkMutationOrigin(request);
    const { id } = await params;
    return privateJson(
      await administerAccount(getDatabase(), request.headers, {
        kind: "update",
        userId: id,
        input: await request.json(),
      }),
    );
  } catch (error) {
    return accountFailure(error);
  }
}
