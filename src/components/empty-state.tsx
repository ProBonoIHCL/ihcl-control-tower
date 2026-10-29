import Link from "next/link";
import { ArrowLeft, type LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export function EmptyState({
  title,
  description,
  icon: Icon,
}: {
  title: string;
  description: string;
  icon: LucideIcon;
}) {
  return (
    <Card className="flex min-h-[390px] flex-col items-center justify-center p-6 text-center sm:p-12">
      <div className="mb-6 flex size-16 items-center justify-center rounded-2xl border border-border bg-muted">
        <Icon
          className="size-7 text-primary"
          strokeWidth={1.5}
          aria-hidden="true"
        />
      </div>
      <Badge>Planned for a later milestone</Badge>
      <h2 className="mt-5 text-xl font-semibold tracking-tight">{title}</h2>
      <p className="mt-3 max-w-md text-sm leading-6 text-muted-foreground">
        {description}
      </p>
      <Button asChild variant="outline" className="mt-7">
        <Link href="/">
          <ArrowLeft />
          Back to home
        </Link>
      </Button>
    </Card>
  );
}
