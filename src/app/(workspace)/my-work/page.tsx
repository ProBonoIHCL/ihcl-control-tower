import { headers } from "next/headers";
import { requireUser } from "@/lib/auth-session";
import { getDatabase } from "@/lib/db";
import { myWork } from "@/lib/my-work";
import { MyWorkList } from "@/components/my-work-list";
import { PageHeader } from "@/components/page-header";
export const metadata = { title: "My Work" };
export default async function MyWork({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireUser();
  const query = Object.fromEntries(
    Object.entries(await searchParams).map(([key, value]) => [
      key,
      Array.isArray(value) ? value.at(-1) : value,
    ]),
  );
  const data = await myWork(getDatabase(), await headers(), query);
  return (
    <>
      <PageHeader
        title="My Work"
        description="Your tasks, actions and commitments in one place."
      />
      <MyWorkList data={data} />
    </>
  );
}
