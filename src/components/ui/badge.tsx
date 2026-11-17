import { cn } from "@/lib/utils";

export function Badge({
  className,
  tone,
  ...props
}: React.ComponentProps<"span"> & { tone?: "alert" }) {
  return (
    <span
      data-slot="badge"
      className={cn(
        "inline-flex items-center gap-2 rounded-full border border-border bg-white px-3 py-1 text-xs font-medium leading-5 text-muted-foreground",
        tone === "alert" && "border-red-200 bg-red-50 text-red-800",
        className,
      )}
      {...props}
    />
  );
}
