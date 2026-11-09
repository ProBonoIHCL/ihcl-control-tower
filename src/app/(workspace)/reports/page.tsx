import { headers } from "next/headers";
import { redirect, notFound } from "next/navigation";
import { AccountError } from "@/lib/access-error";
import { requireUser } from "@/lib/auth-session";
import { canViewReports } from "@/lib/report-rules";
import { reports } from "@/lib/reports";
import { getDatabase } from "@/lib/db";
import { PageHeader } from "@/components/page-header";
import { ManagementReports } from "@/components/management-reports";
export const metadata = { title: "Reports" };
export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  if (!canViewReports(user)) redirect("/my-work");
  const raw = Object.fromEntries(
    Object.entries(await searchParams).map(([k, v]) => [
      k,
      Array.isArray(v) ? v.at(-1) : v,
    ]),
  );
  let data;
  try {
    data = await reports(getDatabase(), await headers(), raw);
  } catch (error) {
    if (error instanceof AccountError) {
      if (error.status === 404) notFound();
      if (error.status === 401) redirect("/login");
      if (error.status === 403) redirect("/my-work");
    }
    throw error;
  }
  return (
    <>
      <PageHeader
        eyebrow="Reports"
        title={
          data.role === "department_head"
            ? "Department Dashboard"
            : "Manager Dashboard"
        }
        description={
          data.role === "department_head"
            ? "Department delivery, outstanding commitments and the people who need to act."
            : "Delivery and responsibilities within the projects you manage."
        }
      />
      <ManagementReports data={data} />
    </>
  );
}
