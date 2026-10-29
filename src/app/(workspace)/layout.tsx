import { AppShell } from "@/components/layout/app-shell";
import { requireUser } from "@/lib/auth-session";

export default async function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();
  return (
    <AppShell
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
