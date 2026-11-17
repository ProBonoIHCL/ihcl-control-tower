"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { cn } from "@/lib/utils";

/** Fired after any change that can alter the unread count. */
export const NOTIFICATIONS_CHANGED = "notifications:changed";
export function announceNotificationsChanged() {
  window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
}

/**
 * Unread count refresh policy (no polling, no sockets): the server renders the
 * initial count; the client re-reads it after navigation, when the window
 * regains focus, and after in-app actions announce a change.
 */
export function useUnreadCount(initial: number) {
  const pathname = usePathname();
  const [count, setCount] = useState(initial);
  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      try {
        const response = await fetch("/api/notifications/count", {
          cache: "no-store",
        });
        if (!response.ok) return;
        const body = (await response.json()) as { unread: number };
        if (!cancelled) setCount(body.unread);
      } catch {
        // Keep the last known count when offline.
      }
    };
    void refresh();
    const onFocus = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    window.addEventListener(NOTIFICATIONS_CHANGED, refresh);
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      window.removeEventListener(NOTIFICATIONS_CHANGED, refresh);
      window.removeEventListener("focus", onFocus);
    };
  }, [pathname]);
  return count;
}

export function CountBadge({
  count,
  className,
}: {
  count: number;
  className?: string;
}) {
  if (count <= 0) return null;
  return (
    <span
      className={cn(
        "inline-flex min-w-5 items-center justify-center rounded-full bg-[var(--tone-red-fg)] px-1.5 text-[11px] font-semibold leading-5 text-white tabular-nums",
        className,
      )}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

export function NotificationBell({ count }: { count: number }) {
  const shown = count > 99 ? "99+" : String(count);
  return (
    <Link
      href="/notifications"
      aria-label={
        count > 0 ? `Notifications, ${shown} unread` : "Notifications"
      }
      className="relative flex size-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
    >
      <Bell className="size-5" strokeWidth={1.8} aria-hidden="true" />
      <CountBadge count={count} className="absolute right-0.5 top-1" />
    </Link>
  );
}
