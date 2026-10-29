import { cn } from "@/lib/utils";

export function Badge({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="badge"
      className={cn(
        "inline-flex items-center gap-2 rounded-full border border-border bg-white px-3 py-1 text-xs font-medium leading-5 text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}
