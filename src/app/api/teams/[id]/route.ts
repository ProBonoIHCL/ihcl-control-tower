import { getDatabase } from "@/lib/db";
import { saveTeam } from "@/lib/team-admin";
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
      await saveTeam(
        getDatabase(),
        request.headers,
        await request.json(),
        (await params).id,
      ),
    );
  } catch (error) {
    return accountFailure(error);
  }
}
