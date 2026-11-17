import { cn } from "@/lib/utils";

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (
    (parts[0]?.[0] ?? "") + (parts.length > 1 ? parts.at(-1)![0] : "")
  ).toUpperCase();
}

export function Avatar({
  name,
  size = "sm",
  className,
}: {
  name: string;
  size?: "xs" | "sm" | "md";
  className?: string;
}) {
  return (
    // Initials are drawn with CSS generated content so they never become part
    // of a control's visible text (keeps accessible names matching labels).
    <span
      aria-hidden="true"
      data-initials={initials(name)}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-semibold before:content-[attr(data-initials)]",
        size === "xs" && "size-6 bg-muted text-[10px] text-muted-foreground",
        size === "sm" && "size-7 bg-muted text-[11px] text-muted-foreground",
        size === "md" && "size-9 bg-primary text-xs text-primary-foreground",
        className,
      )}
    />
  );
}

/** Avatar with a visible name, for tables and ownership lists. */
export function Person({ name, you }: { name: string; you?: boolean }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <Avatar name={name} size="xs" />
      <span className="truncate">{you ? "You" : name}</span>
    </span>
  );
}
