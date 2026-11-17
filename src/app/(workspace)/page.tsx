import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth-session";
import { hasPermission } from "@/lib/roles";

export default async function Home() {
  const user = await requireUser();
  redirect(
    hasPermission(user, "accounts:manage") ? "/settings/users" : "/my-work",
  );
}
