import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth-session";
import { PageHeader } from "@/components/page-header";
import { UserAdministration } from "@/components/user-administration";
import { getDatabase } from "@/lib/db";
export const metadata = { title: "User accounts" };
export default async function UsersPage() {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/settings");
  const users = await getDatabase().user.findMany({
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: 26,
    select: { id: true, name: true, email: true, role: true, banned: true },
  });
  return (
    <>
      <PageHeader
        title="User accounts"
        description="Provide access, manage account status and help people recover their accounts."
      />
      <UserAdministration
        currentId={user.id}
        initialUsers={users.slice(0, 25)}
        initialHasMore={users.length > 25}
      />
    </>
  );
}
