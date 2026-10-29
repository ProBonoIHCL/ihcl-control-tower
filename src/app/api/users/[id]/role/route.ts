import { getDatabase } from "@/lib/db";
import { changeOperationalRole } from "@/lib/team-admin";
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
    return privateJson(
      await changeOperationalRole(
        getDatabase(),
        request.headers,
        (await params).id,
        await request.json(),
      ),
    );
  } catch (error) {
    return accountFailure(error);
  }
}
