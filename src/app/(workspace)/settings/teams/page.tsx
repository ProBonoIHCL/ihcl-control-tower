import { requirePagePermission } from "@/lib/auth-session";
import { getDatabase } from "@/lib/db";
import { listTeams } from "@/lib/directory";
import { TeamAdministration } from "@/components/team-administration";
import { PageHeader } from "@/components/page-header";
export const metadata = { title: "Manage teams" };
export default async function TeamsPage() {
  const user = await requirePagePermission("teams:manage");
  const teams = await listTeams(getDatabase(), user);
  const accounts = await getDatabase().user.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, email: true, banned: true },
  });
  return (
    <>
      <PageHeader
        title="Manage teams"
        description="Organize the S&S department into practical teams. Keep membership and ownership clear."
      />
      <TeamAdministration teams={teams} accounts={accounts} />
    </>
  );
}
