"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShieldCheck, Megaphone, LogOut, RefreshCw, Send, Sparkles, PartyPopper, Bell } from "lucide-react";

type AnnouncementCategory = "NEW_FEATURE" | "FESTIVAL_GREETING" | "GENERAL_UPDATE";
type AnnouncementAudience = "EVERYONE" | "SELECTED_USERS";

type AnnouncementItem = {
  id: string;
  category: AnnouncementCategory;
  title: string;
  message: string;
  audience: AnnouncementAudience;
  publishedByEmail: string;
  publishedAt: string;
  recipientCount: number;
};

type TargetUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  roleTitle: string | null;
  isOwner: boolean;
};

type TargetCompany = {
  id: string;
  name: string;
  isSuspended: boolean;
  users: TargetUser[];
};

const CATEGORY_META: Record<AnnouncementCategory, { label: string; badge: string; icon: typeof Sparkles }> = {
  NEW_FEATURE: { label: "New Feature", badge: "bg-indigo-500/10 text-indigo-700", icon: Sparkles },
  FESTIVAL_GREETING: { label: "Festival Greeting", badge: "bg-amber-500/10 text-amber-700", icon: PartyPopper },
  GENERAL_UPDATE: { label: "General Update", badge: "bg-emerald-500/10 text-emerald-700", icon: Bell },
};

const button = "inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm font-medium hover:bg-secondary disabled:opacity-50";
const field = "rounded-xl border border-border bg-card px-3 py-2 text-sm";

export function AnnouncementsPanel({ email }: { email: string }) {
  const router = useRouter();
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [companies, setCompanies] = useState<TargetCompany[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [category, setCategory] = useState<AnnouncementCategory>("NEW_FEATURE");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [audience, setAudience] = useState<AnnouncementAudience>("EVERYONE");
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [companyFilter, setCompanyFilter] = useState("ALL");

  const api = useCallback(async (url: string, init?: RequestInit) => {
    const response = await fetch(url, { ...init, cache: "no-store" });
    if (response.status === 401) {
      router.replace("/platform-admin/login");
      throw new Error("Your admin session has expired. Sign in again.");
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Unable to load announcements.");
    return data;
  }, [router]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await api("/api/platform-admin/announcements?includeTargets=1");
      setAnnouncements(data.announcements || []);
      setCompanies(data.companies || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load announcements.");
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const data = await api("/api/platform-admin/announcements?includeTargets=1", { signal: controller.signal });
        if (!controller.signal.aborted) {
          setAnnouncements(data.announcements || []);
          setCompanies(data.companies || []);
          setError("");
        }
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Unable to load announcements.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [api]);

  async function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const data = await api("/api/platform-admin/announcements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          title,
          message,
          audience,
          ...(audience === "SELECTED_USERS" ? { userIds: selectedUserIds } : {}),
        }),
      });
      setAnnouncements((prev) => [data.announcement, ...prev]);
      setTitle("");
      setMessage("");
      setSelectedUserIds([]);
      setNotice("Announcement published. Feature access remains unchanged.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to publish announcement.");
    } finally {
      setSaving(false);
    }
  }

  async function logout() {
    try {
      await api("/api/platform-admin/logout", { method: "POST" });
      router.replace("/platform-admin/login");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign out.");
    }
  }

  return (
    <main className="mx-auto min-h-screen max-w-screen-2xl space-y-6 p-4 md:p-8">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card p-5">
        <div className="flex items-center gap-3">
          <div className="rounded-2xl bg-primary/10 p-3 text-primary"><Megaphone size={28} /></div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">OITS CRM · Platform Admin</p>
            <h1 className="text-2xl font-bold">Announcements</h1>
            <p className="mt-1 break-all text-xs text-muted-foreground">{email}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/platform-admin" className={button}><ShieldCheck size={16} />Dashboard</Link>
          <Link href="/platform-admin/announcements" className={`${button} border-primary/40 bg-primary/10 text-primary`}><Megaphone size={16} />Announcements</Link>
          <button type="button" className={button} disabled={loading} onClick={() => void load()}><RefreshCw size={16} />Refresh</button>
          <button type="button" className={button} onClick={() => void logout()}><LogOut size={16} />Sign out</button>
        </div>
      </header>

      {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-600">{error}</p>}
      {notice && <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-700">{notice}</p>}

      <div className="grid gap-6 lg:grid-cols-5">
        <section className="rounded-2xl border border-border bg-card p-5 lg:col-span-2">
          <h2 className="text-lg font-semibold">Publish Announcement</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Broadcast New Feature updates, Festival Greetings, or General Updates to everyone or selected users. Publishing does not alter feature access.
          </p>
          <form onSubmit={handlePublish} className="mt-4 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as AnnouncementCategory)}
                className={`${field} w-full`}
              >
                <option value="NEW_FEATURE">New Feature</option>
                <option value="FESTIVAL_GREETING">Festival Greeting</option>
                <option value="GENERAL_UPDATE">General Update</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Title</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Happy Diwali from OITS CRM"
                className={`${field} w-full`}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Message</label>
              <textarea
                required
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write your announcement message…"
                className={`${field} w-full`}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Audience</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAudience("EVERYONE")}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold ${audience === "EVERYONE" ? "border-primary bg-primary/10 text-primary" : "border-border"}`}
                >
                  Everyone
                </button>
                <button
                  type="button"
                  onClick={() => setAudience("SELECTED_USERS")}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold ${audience === "SELECTED_USERS" ? "border-primary bg-primary/10 text-primary" : "border-border"}`}
                >
                  Selected Users
                </button>
              </div>
            </div>

            {audience === "SELECTED_USERS" && (
              <div className="space-y-2 rounded-xl border border-border p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">Select Recipients ({selectedUserIds.length})</span>
                  <select
                    aria-label="Filter companies"
                    className="rounded-lg border border-border bg-card px-2 py-1 text-xs"
                    value={companyFilter}
                    onChange={(e) => setCompanyFilter(e.target.value)}
                  >
                    <option value="ALL">All companies</option>
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                  {companies
                    .filter((c) => companyFilter === "ALL" || c.id === companyFilter)
                    .map((company) => (
                      <div key={company.id} className="space-y-1">
                        <p className="text-[11px] font-semibold text-muted-foreground">{company.name}</p>
                        {company.users.map((u) => (
                          <label key={u.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-xs hover:bg-secondary/50">
                            <input
                              type="checkbox"
                              checked={selectedUserIds.includes(u.id)}
                              onChange={(e) => {
                                if (e.target.checked) setSelectedUserIds((prev) => [...new Set([...prev, u.id])]);
                                else setSelectedUserIds((prev) => prev.filter((id) => id !== u.id));
                              }}
                            />
                            <span className="truncate font-medium">{u.name}</span>
                            <span className="truncate text-muted-foreground">({u.email})</span>
                          </label>
                        ))}
                      </div>
                    ))}
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={saving || (audience === "SELECTED_USERS" && !selectedUserIds.length)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
            >
              <Send size={15} />
              {saving ? "Publishing…" : "Publish Announcement"}
            </button>
          </form>
        </section>

        <section className="rounded-2xl border border-border bg-card p-5 lg:col-span-3">
          <h2 className="text-lg font-semibold">Published Announcements</h2>
          <p className="mt-1 text-xs text-muted-foreground">Recent announcements visible in OITS CRM notifications.</p>
          <div className="mt-4 space-y-3">
            {loading && <p className="py-8 text-center text-sm text-muted-foreground">Loading announcements…</p>}
            {!loading && !announcements.length && (
              <p className="py-10 text-center text-sm text-muted-foreground">No announcements published yet.</p>
            )}
            {announcements.map((item) => {
              const meta = CATEGORY_META[item.category];
              const Icon = meta.icon;
              return (
                <article key={item.id} className="rounded-xl border border-border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${meta.badge}`}>
                        <Icon size={12} />
                        {meta.label}
                      </span>
                      <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                        {item.audience === "EVERYONE" ? "Everyone" : `${item.recipientCount} Selected User(s)`}
                      </span>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {new Date(item.publishedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })}
                    </span>
                  </div>
                  <h3 className="mt-2 font-semibold">{item.title}</h3>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{item.message}</p>
                </article>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
}
