import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDatabase } from "@/lib/db";
import { authorizeRequest } from "@/lib/authorization";
import { AccountError } from "@/lib/access-error";
import { hasPermission, type Permission } from "@/lib/roles";

export async function requireUser() {
  try {
    return await authorizeRequest(getDatabase(), await headers());
  } catch (error) {
    if (error instanceof AccountError && error.status === 401)
      redirect("/login");
    throw error;
  }
}

export async function requirePagePermission(permission: Permission) {
  const user = await requireUser();
  if (!hasPermission(user, permission)) redirect("/settings");
  return user;
}
