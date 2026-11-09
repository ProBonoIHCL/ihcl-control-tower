"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "./ui/button";
export function ReportRefresh() {
  const router = useRouter(),
    [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() => start(() => router.refresh())}
    >
      {pending ? "Refreshing reports…" : "Refresh reports"}
    </Button>
  );
}
