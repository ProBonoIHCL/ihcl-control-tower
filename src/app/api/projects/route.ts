import { getDatabase } from "@/lib/db";
import { listProjects, createProject } from "@/lib/projects";
import {
  checkMutationOrigin,
  privateJson,
  accountFailure,
} from "@/lib/account-http";
export async function GET(request: Request) {
  try {
    const query = Object.fromEntries(new URL(request.url).searchParams);
    return privateJson(
      await listProjects(getDatabase(), request.headers, query),
    );
  } catch (error) {
    return accountFailure(error);
  }
}
export async function POST(request: Request) {
  try {
    checkMutationOrigin(request);
    return privateJson(
      await createProject(getDatabase(), request.headers, await request.json()),
      201,
    );
  } catch (error) {
    return accountFailure(error);
  }
}
