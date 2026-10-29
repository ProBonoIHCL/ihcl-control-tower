import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { sections } from "@/lib/navigation";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";

export const dynamicParams = false;

export function generateStaticParams() {
  return sections
    .filter((section) => section.href !== "/")
    .map((section) => ({ section: section.href.slice(1) }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ section: string }>;
}): Promise<Metadata> {
  const { section } = await params;
  return {
    title:
      sections.find((item) => item.href === `/${section}`)?.title ??
      "Page not found",
  };
}

export default async function SectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  const item = sections.find((entry) => entry.href === `/${section}`);
  if (!item || !("empty" in item)) notFound();
  return (
    <>
      <PageHeader
        eyebrow="Workspace"
        title={item.title}
        description={item.description}
      />
      <EmptyState
        title={item.empty}
        description={item.detail}
        icon={item.icon}
      />
      <p className="my-6 text-center text-xs text-muted-foreground">
        You are viewing the Milestone 01 application shell.
      </p>
    </>
  );
}
