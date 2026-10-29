import { requirePagePermission } from "@/lib/auth-session";
import { PageHeader } from "@/components/page-header";
import { UserAdministration } from "@/components/user-administration";
import { getDatabase } from "@/lib/db";
import { listAdminUsers } from "@/lib/directory";
export const metadata = { title: "User accounts" };
export default async function UsersPage() {
  const user = await requirePagePermission("accounts:manage");
  const data = await listAdminUsers(getDatabase(), new URLSearchParams());
  const teams = await getDatabase().team.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, active: true },
  });
  return (
    <>
      <PageHeader
        title="User accounts"
        description="Provide access, manage account status and help people recover their accounts."
      />
      <UserAdministration
        currentId={user.id}
        initialUsers={data.users}
        initialHasMore={data.hasMore}
        teams={teams}
      />
    </>
  );
}
