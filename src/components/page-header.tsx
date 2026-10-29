export function PageHeader({
  title,
  description,
  eyebrow,
}: {
  title: string;
  description: string;
  eyebrow?: string;
}) {
  return (
    <div className="mb-8">
      {eyebrow && (
        <p className="mb-3 text-[10px] font-semibold uppercase tracking-[.18em] text-primary">
          {eyebrow}
        </p>
      )}
      <h1 className="text-3xl font-semibold tracking-[-.035em] sm:text-4xl">
        {title}
      </h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
        {description}
      </p>
    </div>
  );
}
