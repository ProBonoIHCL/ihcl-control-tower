import { AppShell } from "@/components/layout/app-shell";
import { requireUser } from "@/lib/auth-session";
import { getDatabase } from "@/lib/db";
import { unreadCount } from "@/lib/inbox";

export default async function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();
  const unread = await unreadCount(getDatabase(), user.id);
  return (
    <AppShell
      unreadCount={unread}
      user={{
        name: user.name,
        email: user.email,
        role: user.role ?? "user",
        operationalRole: user.operationalRole,
      }}
    >
      {children}
    </AppShell>
  );
}
