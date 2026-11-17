"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Layers2, Menu } from "lucide-react";
import { sections } from "@/lib/navigation";
import { canViewReports } from "@/lib/report-rules";
import { hasPermission } from "@/lib/roles";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { AccountMenu, type ShellUser } from "@/components/account-menu";
import {
  CountBadge,
  NotificationBell,
  useUnreadCount,
} from "@/components/notification-bell";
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
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-white shadow-sm">
        <Layers2 className="size-5" aria-hidden="true" />
      </span>
      <span className="leading-tight">
        <span className="block text-[15px] font-semibold tracking-tight">
          IHCL S&S
        </span>
        <span className="block text-[13px] text-muted-foreground">
          Control Tower
        </span>
      </span>
    </Link>
  );
}

function isCurrent(pathname: string, href: string) {
  return href === "/"
    ? pathname === "/"
    : pathname === href || pathname.startsWith(`${href}/`);
}

function visibleSections(user: ShellUser) {
  return sections.filter(
    (section) =>
      (section.href !== "/reports" || canViewReports(user)) &&
      // Administrators land on account management; Home has no work for them.
      (section.href !== "/" || !hasPermission(user, "accounts:manage")),
  );
}

function Navigation({
  onNavigate,
  user,
  unread,
}: {
  onNavigate?: () => void;
  user: ShellUser;
  unread: number;
}) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main navigation" className="space-y-1">
      {visibleSections(user).map(({ href, title, icon: Icon }) => {
        const current = isCurrent(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={current ? "page" : undefined}
            className={cn(
              "flex min-h-11 items-center gap-3 rounded-lg px-3 text-[15px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring",
              current && "bg-accent text-primary hover:bg-accent",
            )}
          >
            <Icon
              className="size-[19px]"
              strokeWidth={current ? 2 : 1.7}
              aria-hidden="true"
            />
            {title}
            {href === "/notifications" && (
              <CountBadge count={unread} className="ml-auto" />
            )}
          </Link>
        );
      })}
    </nav>
  );
}

export function AppShell({
  children,
  user,
  unreadCount,
}: {
  children: React.ReactNode;
  user: ShellUser;
  unreadCount: number;
}) {
  const pathname = usePathname();
  const unread = useUnreadCount(unreadCount);
  const title =
    sections.find((section) => isCurrent(pathname, section.href))?.title ?? "";
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-dvh">
      <a
        href="#main-content"
        className="sr-only fixed left-4 top-3 z-[60] rounded-lg bg-primary p-3 text-white focus:not-sr-only"
      >
        Skip to content
      </a>
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-border bg-white px-4 py-6 lg:flex">
        <div className="px-2">
          <Brand />
        </div>
        <div className="mt-9">
          <Navigation user={user} unread={unread} />
        </div>
      </aside>
      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border bg-white/90 px-4 backdrop-blur sm:px-8 lg:px-10">
          <div className="flex min-w-0 items-center gap-2">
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
                  <SheetTitle className="sr-only">Navigation</SheetTitle>
                  <SheetDescription className="sr-only">
                    Go to a section.
                  </SheetDescription>
                  <Brand />
                  <div className="mt-9">
                    <Navigation
                      user={user}
                      unread={unread}
                      onNavigate={() => setOpen(false)}
                    />
                  </div>
                </SheetContent>
              </Sheet>
            </div>
            <span className="truncate text-[15px] font-semibold">{title}</span>
          </div>
          <div className="flex items-center gap-1 sm:gap-2">
            <NotificationBell count={unread} />
            <AccountMenu user={user} />
          </div>
        </header>
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto max-w-[1440px] px-4 py-7 outline-none sm:px-8 sm:py-9 lg:px-10"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
