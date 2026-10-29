"use client";
import { Button } from "@/components/ui/button";
export default function ProjectError({ reset }: { reset: () => void }) {
  return (
    <div role="alert" className="rounded-xl border border-border bg-white p-6">
      <h2 className="font-semibold">Unable to load projects</h2>
      <p className="my-3 text-sm text-muted-foreground">
        Please try again. Your saved records are preserved.
      </p>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
