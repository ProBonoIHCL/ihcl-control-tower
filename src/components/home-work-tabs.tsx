"use client";
import Link from "next/link";
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import type { Workspace } from "@/lib/my-work";
import { formatCalendarDate } from "@/lib/project-rules";
import { priorityLabels } from "@/lib/task-rules";
import { cn } from "@/lib/utils";
import { DueChip, priorityMarker } from "./work-ui";

type Task = Workspace["sections"]["needs"]["tasks"][number];
type Tab = { key: string; label: string; total: number; tasks: Task[] };

export function HomeWorkTabs({ tabs }: { tabs: Tab[] }) {
  const [selected, setSelected] = useState(tabs[0].key);
  const tab = tabs.find((t) => t.key === selected) ?? tabs[0];
  return (
    <div>
      <div
        role="tablist"
        aria-label="My Work"
        className="-mx-1 flex gap-1 overflow-x-auto border-b border-border"
      >
        {tabs.map((t) => (
          <button
            key={t.key}
            role="tab"
            id={`home-tab-${t.key}`}
            aria-selected={t.key === tab.key}
            aria-controls="home-tab-panel"
            onClick={() => setSelected(t.key)}
            className={cn(
              "-mb-px flex min-h-11 shrink-0 items-center gap-2 border-b-2 border-transparent px-3 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring",
              t.key === tab.key && "border-primary text-foreground",
            )}
          >
            {t.label}
            <span className="rounded-full bg-muted px-2 text-xs tabular-nums">
              {t.total}
            </span>
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id="home-tab-panel"
        aria-labelledby={`home-tab-${tab.key}`}
      >
        {tab.tasks.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Nothing here right now.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {tab.tasks.slice(0, 5).map((t) => (
              <li key={t.id}>
                <Link
                  href={`/projects/${t.projectId}/tasks/${t.id}`}
                  className="group flex items-center gap-3 rounded-lg px-1 py-3.5 hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span
                    className={cn(
                      "size-2.5 shrink-0 rounded-sm",
                      priorityMarker(t.priority),
                    )}
                    title={`${priorityLabels[t.priority]} priority`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">
                      {t.title}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                      {t.project.name} · {t.reason}
                    </span>
                  </span>
                  <span className="hidden shrink-0 flex-col items-end gap-1 text-xs text-muted-foreground sm:flex">
                    {t.dueDate ? `Due ${formatCalendarDate(t.dueDate)}` : ""}
                    <DueChip label={t.deadlineLabel} />
                  </span>
                  <ChevronRight
                    className="size-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
