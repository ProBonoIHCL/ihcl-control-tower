import { getDatabase } from "@/lib/db";
import { authorizeRequest } from "@/lib/authorization";
import { listTeams } from "@/lib/directory";
import { saveTeam } from "@/lib/team-admin";
import {
  checkMutationOrigin,
  accountFailure,
  privateJson,
} from "@/lib/account-http";
export async function GET(request: Request) {
  try {
    const user = await authorizeRequest(getDatabase(), request.headers);
    return privateJson({ teams: await listTeams(getDatabase(), user) });
  } catch (error) {
    return accountFailure(error);
  }
}
export async function POST(request: Request) {
  try {
    checkMutationOrigin(request);
    return privateJson(
      await saveTeam(getDatabase(), request.headers, await request.json()),
      201,
    );
  } catch (error) {
    return accountFailure(error);
  }
}
