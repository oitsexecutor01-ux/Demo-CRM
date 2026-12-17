"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, Megaphone, Sparkles, Check } from "lucide-react";
import { useLiveRefresh, useRealtimeConnected } from "./RealtimeProvider";

type NotificationAlert = {
  id: string;
  title: string;
  message: string;
  href: string;
  featureKey: string | null;
  createdAt: string;
};

type AnnouncementAlert = {
  id: string;
  category: "NEW_FEATURE" | "FESTIVAL_GREETING" | "GENERAL_UPDATE";
  title: string;
  message: string;
  publishedAt: string;
  isRead: boolean;
};

const CATEGORY_LABEL: Record<AnnouncementAlert["category"], string> = {
  NEW_FEATURE: "New Feature",
  FESTIVAL_GREETING: "Festival Greeting",
  GENERAL_UPDATE: "General Update",
};

export function LiveNotifications() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<{ href: string; label: string; count: number }[]>([]);
  const [notifications, setNotifications] = useState<NotificationAlert[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementAlert[]>([]);
  const [error, setError] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const connected = useRealtimeConnected();

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch("/api/notifications", { cache: "no-store", signal });
      if (!response.ok) throw new Error("Unable to load updates.");
      const data = await response.json();
      if (!signal?.aborted) {
        setItems(data.items || []);
        setNotifications(data.notifications || []);
        setAnnouncements(data.announcements || []);
        setError("");
      }
    } catch {
      if (!signal?.aborted) setError("Unable to load updates. Try again shortly.");
    }
  }, []);

  useLiveRefresh(["chat", "tasks", "daily-logs", "reminders", "follow-ups", "team"], load);
  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve().then(() => load(controller.signal));
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  async function markRead(kind: "notification" | "announcement", id: string) {
    if (kind === "notification") {
      setNotifications((prev) => prev.filter((n) => n.id !== id));
    } else {
      setAnnouncements((prev) => prev.map((a) => (a.id === id ? { ...a, isRead: true } : a)));
    }
    try {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, id }),
      });
    } catch {
      // Ignore transient network errors on read-state update.
    }
  }

  const unreadAnnouncements = announcements.filter((a) => !a.isRead);
  const count =
    items.reduce((sum, item) => sum + item.count, 0) +
    notifications.length +
    unreadAnnouncements.length;

  return (
    <div className="relative ml-3" ref={root}>
      <button
        type="button"
        aria-label={`Updates: ${count} items need attention`}
        aria-expanded={open}
        aria-controls="live-updates"
        onClick={() => {
          setOpen((value) => !value);
          void load();
        }}
        className="relative rounded-xl border border-border bg-card p-2.5 text-card-foreground"
      >
        <Bell className="h-5 w-5" />
        {count > 0 && (
          <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-destructive px-1 text-[10px] font-bold text-white">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>
      {open && (
        <div
          id="live-updates"
          className="absolute right-0 top-full z-50 mt-2 max-h-[80vh] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl border border-border bg-card p-3 text-card-foreground shadow-xl"
        >
          <p className="px-2 text-sm font-semibold">Updates</p>
          <p className="mb-2 px-2 text-xs text-muted-foreground">
            {connected ? "Live updates connected" : "Automatically checking for updates"}
          </p>
          {error && (
            <p role="alert" className="p-2 text-xs text-destructive">
              {error}
            </p>
          )}

          {notifications.length > 0 && (
            <div className="mb-2 space-y-1.5 border-b border-border pb-2">
              {notifications.map((n) => (
                <Link
                  key={n.id}
                  href={n.href}
                  onClick={() => {
                    void markRead("notification", n.id);
                    setOpen(false);
                  }}
                  className="block rounded-xl border border-indigo-200 bg-indigo-50/70 p-2.5 text-xs hover:bg-indigo-100/70"
                >
                  <div className="flex items-center gap-1.5 font-semibold text-indigo-900">
                    <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                    {n.title}
                  </div>
                  {n.message && <p className="mt-1 text-slate-600">{n.message}</p>}
                </Link>
              ))}
            </div>
          )}

          {items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className="flex items-center justify-between gap-3 rounded-xl px-2 py-2.5 text-sm hover:bg-muted"
            >
              <span>{item.label}</span>
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold">{item.count}</span>
            </Link>
          ))}

          {announcements.length > 0 && (
            <div className="mt-2 space-y-1.5 border-t border-border pt-2">
              <p className="flex items-center gap-1.5 px-2 text-xs font-semibold text-muted-foreground">
                <Megaphone className="h-3.5 w-3.5" />
                Announcements
              </p>
              {announcements.map((a) => (
                <div
                  key={a.id}
                  className={`rounded-xl border p-2.5 text-xs ${a.isRead ? "border-border bg-card opacity-75" : "border-amber-200 bg-amber-50/60"}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-semibold">
                      {CATEGORY_LABEL[a.category]}
                    </span>
                    {!a.isRead && (
                      <button
                        type="button"
                        onClick={() => void markRead("announcement", a.id)}
                        className="inline-flex items-center gap-1 text-[10px] font-semibold text-primary hover:underline"
                      >
                        <Check className="h-3 w-3" />
                        Mark read
                      </button>
                    )}
                  </div>
                  <p className="mt-1 font-semibold text-slate-900">{a.title}</p>
                  <p className="mt-0.5 whitespace-pre-wrap text-slate-600">{a.message}</p>
                </div>
              ))}
            </div>
          )}

          {!error && items.length > 0 && count === 0 && announcements.length === 0 && (
            <p className="p-2 text-xs text-muted-foreground">You’re all caught up.</p>
          )}
        </div>
      )}
    </div>
  );
}
