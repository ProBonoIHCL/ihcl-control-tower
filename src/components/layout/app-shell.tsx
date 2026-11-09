"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  ArrowUpRight,
  Layers2,
  Menu,
  PanelLeft,
  ChevronRight,
} from "lucide-react";
import { sections } from "@/lib/navigation";
import { canViewReports } from "@/lib/report-rules";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AccountMenu, type ShellUser } from "@/components/account-menu";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

function Brand() {
  return (
    <Link
      href="/"
      className="flex min-h-11 items-center gap-3 rounded-md pr-8 focus-visible:outline-2 focus-visible:outline-ring"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-white">
        <Layers2 className="size-5" aria-hidden="true" />
      </span>
      <span>
        <span className="block text-sm font-semibold tracking-wide">
          IHCL S&S
        </span>
        <span className="block text-xs text-muted-foreground">
          Control Tower
        </span>
      </span>
    </Link>
  );
}

function Navigation({
  onNavigate,
  user,
}: {
  onNavigate?: () => void;
  user: ShellUser;
}) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main navigation" className="space-y-1">
      {sections
        .filter(
          (section) => section.href !== "/reports" || canViewReports(user),
        )
        .map(({ href, title, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={
              pathname === href ||
              (href !== "/" && pathname.startsWith(`${href}/`))
                ? "page"
                : undefined
            }
            className={cn(
              "group flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring",
              (pathname === href ||
                (href !== "/" && pathname.startsWith(`${href}/`))) &&
                "bg-accent text-primary hover:bg-accent",
            )}
          >
            <Icon className="size-[18px]" aria-hidden="true" />
            {title}
            {(pathname === href ||
              (href !== "/" && pathname.startsWith(`${href}/`))) && (
              <span
                aria-hidden="true"
                className="ml-auto size-1.5 rounded-full bg-primary"
              />
            )}
          </Link>
        ))}
    </nav>
  );
}

function SidebarNote() {
  return (
    <div className="rounded-xl border border-border bg-muted/60 p-4">
      <p className="text-xs font-semibold text-foreground">
        A foundation for better work
      </p>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">
        Plan your day, record work and see who needs to act next.
      </p>
      <span className="mt-3 inline-block text-[10px] font-semibold uppercase tracking-[.15em] text-primary">
        Milestone 12 · Management reports
      </span>
    </div>
  );
}

export function AppShell({
  children,
  user,
}: {
  children: React.ReactNode;
  user: ShellUser;
}) {
  const pathname = usePathname();
  const title =
    sections.find((section) => section.href === pathname)?.title ??
    (pathname.startsWith("/settings")
      ? "Settings"
      : pathname.startsWith("/projects/")
        ? "Projects"
        : "Page");
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-dvh">
      <a
        href="#main-content"
        className="sr-only fixed left-4 top-3 z-[60] rounded-lg bg-primary p-3 text-white focus:not-sr-only"
      >
        Skip to content
      </a>
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-border bg-white p-5 lg:flex">
        <Brand />
        <div className="mb-3 mt-10 px-3 text-[10px] font-semibold uppercase tracking-[.17em] text-muted-foreground">
          Workspace
        </div>
        <Navigation user={user} />
        <div className="mt-auto pt-8">
          <SidebarNote />
          <p className="mt-5 flex items-center gap-2 px-1 text-xs text-muted-foreground">
            <PanelLeft className="size-3.5" aria-hidden="true" />
            S&S department workspace
          </p>
        </div>
      </aside>
      <div className="lg:pl-64">
        <header className="flex h-[76px] items-center justify-between gap-3 border-b border-border bg-white px-4 sm:px-8 lg:px-10">
          <div className="flex min-w-0 items-center gap-3">
            <div className="lg:hidden">
              <Sheet open={open} onOpenChange={setOpen}>
                <SheetTrigger asChild>
                  <Button
                    variant="ghost"
                    className="px-3"
                    aria-label="Open navigation"
                  >
                    <Menu />
                  </Button>
                </SheetTrigger>
                <SheetContent>
                  <SheetTitle className="sr-only">
                    Workspace navigation
                  </SheetTitle>
                  <SheetDescription className="sr-only">
                    Navigate the IHCL S&S Control Tower workspace.
                  </SheetDescription>
                  <Brand />
                  <div className="mt-9">
                    <Navigation user={user} onNavigate={() => setOpen(false)} />
                  </div>
                  <div className="mt-auto">
                    <SidebarNote />
                  </div>
                </SheetContent>
              </Sheet>
            </div>
            <div className="flex items-center gap-2 text-xs sm:text-sm">
              <span className="hidden text-muted-foreground sm:inline">
                Workspace
              </span>
              <ChevronRight
                className="hidden size-3.5 text-muted-foreground sm:inline"
                aria-hidden="true"
              />
              <span className="font-medium">{title}</span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Badge className="shrink-0 text-[10px] sm:text-xs">
              <span
                className="size-1.5 rounded-full bg-primary"
                aria-hidden="true"
              />
              Foundation preview
            </Badge>
            <AccountMenu user={user} />
          </div>
        </header>
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto max-w-[1440px] px-5 py-8 outline-none sm:px-8 sm:py-10 lg:px-10"
        >
          {children}
        </main>
        <footer className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-5 pb-7 text-xs text-muted-foreground sm:px-8 lg:px-10">
          <span>IHCL S&S Control Tower</span>
          <span className="flex items-center gap-1.5">
            Built around clear ownership
            <ArrowUpRight className="size-3" aria-hidden="true" />
          </span>
        </footer>
      </div>
    </div>
  );
}
