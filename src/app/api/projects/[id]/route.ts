import { getDatabase } from "@/lib/db";
import { getProject, mutateProject } from "@/lib/projects";
import {
  checkMutationOrigin,
  privateJson,
  accountFailure,
} from "@/lib/account-http";
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, { params }: Context) {
  try {
    return privateJson(
      await getProject(
        getDatabase(),
        request.headers,
        (await params).id,
        Number(new URL(request.url).searchParams.get("historyPage")) || 1,
      ),
    );
  } catch (error) {
    return accountFailure(error);
  }
}
export async function POST(request: Request, { params }: Context) {
  try {
    checkMutationOrigin(request);
    return privateJson(
      await mutateProject(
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
