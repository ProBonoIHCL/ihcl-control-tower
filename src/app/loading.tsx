export default function Loading() {
  return (
    <div
      role="status"
      className="flex min-h-64 items-center justify-center gap-3 text-sm text-muted-foreground"
    >
      <span
        className="size-4 animate-spin rounded-full border-2 border-border border-t-primary motion-reduce:animate-none"
        aria-hidden="true"
      />
      Loading workspace…
    </div>
  );
}
