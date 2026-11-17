import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth-session";
import { getDatabase } from "@/lib/db";
import { listNotifications } from "@/lib/inbox";
import { AccountError } from "@/lib/access-error";
import { PageHeader } from "@/components/page-header";
import { NotificationList } from "@/components/notification-list";
export const metadata = { title: "Notifications" };
export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireUser();
  const raw = await searchParams;
  const value = (key: string) => {
    const v = raw[key];
    return Array.isArray(v) ? v.at(-1) : v;
  };
  let data;
  try {
    data = await listNotifications(getDatabase(), await headers(), {
      filter: value("filter"),
      page: value("page"),
    });
  } catch (error) {
    if (error instanceof AccountError && error.status === 401)
      redirect("/login");
    throw error;
  }
  return (
    <>
      <PageHeader title="Notifications" />
      <NotificationList data={data} />
    </>
  );
}
