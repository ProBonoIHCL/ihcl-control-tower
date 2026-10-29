import "server-only";
import { createAuth, type Auth } from "@/lib/auth-config";
import { getDatabase } from "@/lib/db";

let auth: Auth | undefined;
export function getAuth() {
  return (auth ??= createAuth(getDatabase()));
}
