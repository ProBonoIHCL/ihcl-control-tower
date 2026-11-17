import { requireUser } from "@/lib/auth-session";
import { PageHeader } from "@/components/page-header";
import { ChangePasswordForm } from "@/components/change-password-form";
export const metadata = { title: "Change password" };
export default async function PasswordPage() {
  await requireUser();
  return (
    <>
      <PageHeader title="Change password" />
      <div className="rounded-xl border border-border bg-white p-6 sm:p-8">
        <ChangePasswordForm />
      </div>
    </>
  );
}
