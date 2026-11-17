import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  CalendarDays,
  ChevronRight,
  CircleDot,
  ClipboardList,
  Clock3,
  FolderKanban,
  History,
  Layers,
  Play,
  Scale,
  Timer,
} from "lucide-react";
import { requireUser } from "@/lib/auth-session";
import { getDatabase } from "@/lib/db";
import { homeOverview } from "@/lib/home";
import { formatCalendarDate, organizationTimeZone } from "@/lib/project-rules";
import { hasPermission } from "@/lib/roles";
import { Badge } from "@/components/ui/badge";
import { Panel, StatCard } from "@/components/ui/panel";
import { HomeWorkTabs } from "@/components/home-work-tabs";
import { daysUntil } from "@/components/work-ui";

export const metadata = { title: "Home" };

function hoursAndMinutes(ms: number) {
  const minutes = Math.floor(ms / 60000);
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}
const when = (value: string) =>
  new Intl.DateTimeFormat("en-IN", {
    timeZone: organizationTimeZone,
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));

export default async function Home() {
  const user = await requireUser();
  if (hasPermission(user, "accounts:manage")) redirect("/settings/users");
  const { work, greeting, projects, activeProjects, activity } =
    await homeOverview(getDatabase(), await headers());
  const s = work.sections;
  const firstName = user.name.trim().split(/\s+/)[0];
  const court = s.needs.tasks[0];
  const timer = work.time.active;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {greeting}, {firstName}
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Here&apos;s your work overview for today.
          </p>
        </div>
        <p className="inline-flex items-center gap-2 rounded-lg border border-border bg-white px-3.5 py-2 text-sm font-medium shadow-[var(--shadow-card)]">
          <CalendarDays
            className="size-4 text-muted-foreground"
            aria-hidden="true"
          />
          {new Intl.DateTimeFormat("en-IN", {
            timeZone: "UTC",
            weekday: "short",
            day: "2-digit",
            month: "short",
            year: "numeric",
          }).format(new Date(`${work.today}T00:00:00Z`))}
        </p>
      </div>

      <section
        aria-label="Summary"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
      >
        <StatCard
          label="Needs my action"
          value={work.counts.needs}
          icon={ClipboardList}
          tone="red"
          href="/my-work#needs-action"
        />
        <StatCard
          label="Due soon"
          value={work.counts.dueSoon}
          icon={CalendarDays}
          tone="amber"
          href="/my-work#deadlines"
        />
        <StatCard
          label="Waiting on others"
          value={work.counts.waiting}
          icon={Clock3}
          tone="neutral"
          href="/my-work#waiting"
        />
        <StatCard
          label="My active tasks"
          value={s.active.total}
          icon={Layers}
          tone="green"
          href="/my-work#active"
        />
        <StatCard
          label="Time today"
          value={hoursAndMinutes(work.time.todayMilliseconds)}
          icon={Timer}
          tone="violet"
        />
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          <Panel
            title="My Work"
            aria-label="My Work overview"
            action={{ href: "/my-work", label: "View all" }}
          >
            <HomeWorkTabs
              tabs={[
                {
                  key: "needs",
                  label: "Needs my action",
                  total: s.needs.total,
                  tasks: s.needs.tasks,
                },
                {
                  key: "progress",
                  label: "In Progress",
                  total: s.active.tasks.filter(
                    (t) => t.status === "in_progress",
                  ).length,
                  tasks: s.active.tasks.filter(
                    (t) => t.status === "in_progress",
                  ),
                },
                {
                  key: "waiting",
                  label: "Waiting",
                  total: s.waiting.total,
                  tasks: s.waiting.tasks,
                },
                {
                  key: "all",
                  label: "All",
                  total: s.active.total,
                  tasks: s.active.tasks,
                },
              ]}
            />
          </Panel>
          <div className="grid gap-6 md:grid-cols-2">
            <Panel title="Work timer" icon={Timer} aria-label="Work timer">
              {timer ? (
                <div className="flex items-center gap-4">
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-accent text-primary">
                    <CircleDot className="size-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <Badge tone={timer.state === "running" ? "green" : "amber"}>
                      {timer.state === "running" ? "Running" : "Paused"}
                    </Badge>
                    <p className="mt-1.5 truncate text-sm font-semibold">
                      {timer.taskTitle}
                    </p>
                    <Link
                      href="/my-work#work-timer"
                      className="text-sm font-medium text-primary hover:underline"
                    >
                      Manage timer
                    </Link>
                  </div>
                </div>
              ) : (
                <Link
                  href="/my-work#needs-action"
                  className="group flex items-center gap-4 rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-accent text-primary transition-colors group-hover:bg-primary group-hover:text-white">
                    <Play className="ml-0.5 size-5" aria-hidden="true" />
                  </span>
                  <span>
                    <span className="block text-sm font-semibold">
                      Start work
                    </span>
                    <span className="block text-sm text-muted-foreground">
                      No timer running
                    </span>
                  </span>
                </Link>
              )}
            </Panel>
            <Panel title="Whose court?" icon={Scale} aria-label="Whose court">
              {court ? (
                <Link
                  href={`/projects/${court.projectId}/tasks/${court.id}`}
                  className="flex items-center gap-3 rounded-lg border border-primary/15 bg-accent px-4 py-3 hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-primary">
                      Next action: You
                    </span>
                    <span className="block truncate text-sm text-muted-foreground">
                      {court.title}
                    </span>
                  </span>
                  <ChevronRight
                    className="size-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                </Link>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Nothing is waiting on you.
                </p>
              )}
            </Panel>
          </div>
        </div>

        <div className="min-w-0 space-y-6">
          <Panel
            title="Active projects"
            aria-label="Active projects"
            action={
              activeProjects > 0
                ? { href: "/projects?status=active", label: "View all" }
                : undefined
            }
          >
            {projects.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No active projects.
              </p>
            ) : (
              <ul className="space-y-4">
                {projects.map((p) => (
                  <li key={p.id}>
                    <Link
                      href={`/projects/${p.id}`}
                      className="flex items-center gap-3.5 rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                        <FolderKanban className="size-5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-3">
                          <span className="truncate text-sm font-semibold">
                            {p.name}
                          </span>
                          <span className="shrink-0 text-sm font-semibold tabular-nums">
                            {p.completion === null ? "—" : `${p.completion}%`}
                          </span>
                        </span>
                        <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-muted">
                          <span
                            className="block h-full rounded-full bg-primary"
                            style={{ width: `${p.completion ?? 0}%` }}
                          />
                        </span>
                        <span className="mt-1.5 block text-right text-xs text-muted-foreground">
                          Due {formatCalendarDate(p.targetDate)}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel
            title="Upcoming deadlines"
            aria-label="Upcoming deadlines"
            action={{ href: "/my-work#deadlines", label: "View all" }}
          >
            {s.deadlines.tasks.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nothing due in the next seven days.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {s.deadlines.tasks.slice(0, 5).map((t) => {
                  const days = t.dueDate ? daysUntil(t.dueDate, work.today) : 0;
                  return (
                    <li key={t.id} className="flex items-center gap-3 py-3">
                      <CalendarDays
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <Link
                          href={`/projects/${t.projectId}/tasks/${t.id}`}
                          className="block truncate text-sm font-medium hover:underline"
                        >
                          {t.title}
                        </Link>
                        <span className="block text-xs text-muted-foreground">
                          {formatCalendarDate(t.dueDate)}
                        </span>
                      </span>
                      <Badge
                        tone={
                          days < 0 ? "red" : days <= 3 ? "amber" : "neutral"
                        }
                      >
                        {days < 0
                          ? "Overdue"
                          : days === 0
                            ? "Today"
                            : `${days} day${days === 1 ? "" : "s"}`}
                      </Badge>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <Panel
        title="Recent activity"
        icon={History}
        aria-label="Recent activity"
      >
        {activity.length === 0 ? (
          <p className="text-sm text-muted-foreground">No recent activity.</p>
        ) : (
          <ul className="divide-y divide-border">
            {activity.map((a) => (
              <li
                key={a.id}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 text-sm"
              >
                <span className="font-semibold">{a.label}</span>
                <span className="min-w-0 flex-1 text-muted-foreground">
                  <Link
                    href={`/projects/${a.task!.projectId}/tasks/${a.task!.id}`}
                    className="text-foreground hover:underline"
                  >
                    {a.task!.title}
                  </Link>{" "}
                  · {a.actor}
                </span>
                <time
                  dateTime={a.createdAt}
                  className="text-xs text-muted-foreground"
                >
                  {when(a.createdAt)}
                </time>
              </li>
            ))}
          </ul>
        )}
        <Link
          href="/my-work"
          className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
        >
          Go to My Work
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </Panel>
    </div>
  );
}
