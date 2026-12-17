"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, Users, HardDrive, ShieldCheck, LogOut, RefreshCw, Search, X, Rocket, Megaphone, Factory, Check } from "lucide-react";

type Company = {
  id: string; name: string; phone: string; address: string; createdAt: string; isSuspended: boolean;
  workers: number; activeWorkers: number; storageUsedBytes: string; storageLimitBytes: string;
  owners: { name: string; email: string }[];
};
type Overview = {
  companies: Company[]; total: number; page: number; pageSize: number;
  summary: { companies: number; suspended: number; workers: number; owners: number; activeWorkers: number; storageUsedBytes: string; storageLimitBytes: string };
};
type Staff = { id: string; name: string; email: string; roleTitle: string | null; role: string; departmentName: string | null; department: string | null; isOwner: boolean; isActive: boolean };
type Detail = { company: Pick<Company, "id" | "name" | "phone" | "address" | "createdAt" | "isSuspended">; members: Staff[]; total: number; page: number; pageSize: number };
type LaunchUser = { id: string; name: string; email: string; role: string; roleTitle: string | null; isOwner: boolean; isActive: boolean; hasRolePermission: boolean; isSelected: boolean; hasAccess: boolean };
type LaunchCompany = { id: string; name: string; isSuspended: boolean; users: LaunchUser[] };
type FeatureLaunchState = {
  feature: { key: string; mode: "DISABLED" | "SELECTED_USERS" | "ALL_USERS"; launchedAt: string | null; launchedByEmail: string | null; selectedUserIds: string[] };
  companies: LaunchCompany[];
};
const date = (value: string) => new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const bytes = (value: string) => `${(Number(value) / 1_000_000).toLocaleString("en-IN", { maximumFractionDigits: 2 })} MB`;
const button = "inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm font-medium hover:bg-secondary disabled:opacity-50";
const field = "rounded-xl border border-border bg-card px-3 py-2 text-sm";

export function PlatformAdminPanel({ email }: { email: string }) {
  const router = useRouter();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Company | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [staffSearch, setStaffSearch] = useState("");
  const [staffQuery, setStaffQuery] = useState("");
  const [staffPage, setStaffPage] = useState(1);
  const [staffLoading, setStaffLoading] = useState(false);
  const [confirmation, setConfirmation] = useState<Company | null>(null);
  const [saving, setSaving] = useState(false);
  const [launchState, setLaunchState] = useState<FeatureLaunchState | null>(null);
  const [launchLoading, setLaunchLoading] = useState(true);
  const [launchBusy, setLaunchBusy] = useState(false);
  const [launchNotice, setLaunchNotice] = useState("");
  const [showSelectModal, setShowSelectModal] = useState(false);
  const [showLaunchAllConfirm, setShowLaunchAllConfirm] = useState(false);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [companyFilter, setCompanyFilter] = useState("ALL");
  const [userSearch, setUserSearch] = useState("");
  const api = useCallback(async (url: string, init?: RequestInit) => {
    const response = await fetch(url, { ...init, cache: "no-store" });
    if (response.status === 401) { router.replace("/platform-admin/login"); throw new Error("Your admin session has expired. Sign in again."); }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Unable to load platform data.");
    return data;
  }, [router]);
  useEffect(() => {
    const timer = setTimeout(() => { setQuery(search); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    const timer = setTimeout(() => { setStaffQuery(staffSearch); setStaffPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [staffSearch]);
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      setLoading(true); setError("");
      try { const data = await api(`/api/platform-admin/companies?${new URLSearchParams({ search: query, status, page: String(page) })}`, { signal: controller.signal }); if (!controller.signal.aborted) setOverview(data); }
      catch (err) { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Unable to load companies."); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    })();
    return () => controller.abort();
  }, [api, query, status, page, revision]);
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      setLaunchLoading(true);
      try {
        const data = await api("/api/platform-admin/feature-launch", { signal: controller.signal });
        if (!controller.signal.aborted) {
          setLaunchState(data);
          setSelectedUserIds(data.feature.selectedUserIds || []);
        }
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Unable to load feature launch status.");
      } finally {
        if (!controller.signal.aborted) setLaunchLoading(false);
      }
    })();
    return () => controller.abort();
  }, [api, revision]);
  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    void (async () => {
      setStaffLoading(true);
      try { const data = await api(`/api/platform-admin/companies/${encodeURIComponent(selected.id)}?${new URLSearchParams({ search: staffQuery, page: String(staffPage) })}`, { signal: controller.signal }); if (!controller.signal.aborted) setDetail(data); }
      catch (err) { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Unable to load staff."); }
      finally { if (!controller.signal.aborted) setStaffLoading(false); }
    })();
    return () => controller.abort();
  }, [api, selected, staffQuery, staffPage]);
  useEffect(() => {
    if (!selected && !confirmation) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape" && !saving) { setSelected(null); setConfirmation(null); } };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [selected, confirmation, saving]);
  async function handleLaunchSelected() {
    setLaunchBusy(true); setError(""); setLaunchNotice("");
    try {
      const data = await api("/api/platform-admin/feature-launch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "launch_selected", userIds: selectedUserIds }),
      });
      setShowSelectModal(false);
      setLaunchNotice(`Production launched to ${data.selectedCount} selected user(s). ${data.notifiedCount} user(s) notified.`);
      setRevision(v => v + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to launch Production to selected users.");
    } finally {
      setLaunchBusy(false);
    }
  }
  async function handleLaunchAll() {
    setLaunchBusy(true); setError(""); setLaunchNotice("");
    try {
      const data = await api("/api/platform-admin/feature-launch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "launch_all" }),
      });
      setShowLaunchAllConfirm(false);
      setLaunchNotice(`Production launched to all ${data.eligibleCount} active permitted user(s). ${data.notifiedCount} user(s) notified.`);
      setRevision(v => v + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to launch Production to all users.");
    } finally {
      setLaunchBusy(false);
    }
  }
  async function handleDisableFeature() {
    setLaunchBusy(true); setError(""); setLaunchNotice("");
    try {
      await api("/api/platform-admin/feature-launch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "disable" }),
      });
      setLaunchNotice("Production reverted to Coming Soon.");
      setRevision(v => v + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update Production launch status.");
    } finally {
      setLaunchBusy(false);
    }
  }
  async function changeStatus() {
    if (!confirmation) return;
    setSaving(true); setError("");
    try {
      await api(`/api/platform-admin/companies/${encodeURIComponent(confirmation.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isSuspended: !confirmation.isSuspended }) });
      setConfirmation(null); setRevision(value => value + 1);
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to update company."); }
    finally { setSaving(false); }
  }
  async function logout() {
    try { await api("/api/platform-admin/logout", { method: "POST" }); router.replace("/platform-admin/login"); router.refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : "Unable to sign out."); }
  }
  const summary = overview?.summary;
  const cards = [
    { label: "Companies", value: summary?.companies, sub: `${(summary?.companies || 0) - (summary?.suspended || 0)} active`, icon: Building2 },
    { label: "Workers", value: summary?.workers, sub: `${summary?.owners || 0} owners counted separately`, icon: Users },
    { label: "Active worker accounts", value: summary?.activeWorkers, sub: "Enabled accounts; company access follows status", icon: ShieldCheck },
    { label: "Suspended companies", value: summary?.suspended, sub: "Company access paused", icon: Building2 },
    { label: "Storage used", value: summary ? bytes(summary.storageUsedBytes) : undefined, sub: summary ? `of ${bytes(summary.storageLimitBytes)} allocated` : "Company storage", icon: HardDrive },
  ];
  return <main className="mx-auto min-h-screen max-w-screen-2xl space-y-6 p-4 md:p-8">
    <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card p-5">
      <div className="flex items-center gap-3"><div className="rounded-2xl bg-primary/10 p-3 text-primary"><ShieldCheck size={28} /></div><div><p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">OITS CRM</p><h1 className="text-2xl font-bold">Platform Admin</h1><p className="mt-1 break-all text-xs text-muted-foreground">{email}</p></div></div>
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/platform-admin" className={`${button} border-primary/40 bg-primary/10 text-primary`}><ShieldCheck size={16} />Dashboard</Link>
        <Link href="/platform-admin/announcements" className={button}><Megaphone size={16} />Announcements</Link>
        <button className={button} disabled={loading} onClick={() => setRevision(v => v + 1)}><RefreshCw size={16} />Refresh</button>
        <button className={button} onClick={() => void logout()}><LogOut size={16} />Sign out</button>
      </div>
    </header>
    {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-600">{error}</p>}
    <section aria-label="Platform overview" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{cards.map(card => <div key={card.label} className="rounded-2xl border border-border bg-card p-5"><card.icon className="mb-4 text-primary" size={22} /><p className="text-xs text-muted-foreground">{card.label}</p><p className="mt-1 text-2xl font-bold">{card.value ?? "—"}</p><p className="mt-2 text-xs text-muted-foreground">{card.sub}</p></div>)}</section>
    <section aria-label="Feature Launch" className="rounded-2xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="rounded-2xl bg-primary/10 p-3 text-primary"><Rocket size={22} /></div>
          <div>
            <h2 className="text-lg font-semibold">Feature Launch</h2>
            <p className="mt-1 text-xs text-muted-foreground">Control staged rollouts for gated features. Role permissions continue to apply after launch.</p>
          </div>
        </div>
        {launchNotice && <p className="rounded-xl bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700">{launchNotice}</p>}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-secondary/20 p-4">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 rounded-xl bg-card p-2.5 border border-border"><Factory size={20} className="text-primary" /></div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold">Production</h3>
              {launchLoading ? <span className="text-xs text-muted-foreground">Loading…</span> : (
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  launchState?.feature.mode === "ALL_USERS" ? "bg-emerald-500/15 text-emerald-700" :
                  launchState?.feature.mode === "SELECTED_USERS" ? "bg-amber-500/15 text-amber-700" :
                  "bg-slate-500/15 text-slate-600"
                }`}>
                  {launchState?.feature.mode === "ALL_USERS" ? "Launched All" :
                   launchState?.feature.mode === "SELECTED_USERS" ? `Launched to Selected Users (${launchState.feature.selectedUserIds.length})` :
                   "Coming Soon (Not Launched)"}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {launchState?.feature.mode === "ALL_USERS"
                ? "Open for all active users across all companies who have Production role permission."
                : launchState?.feature.mode === "SELECTED_USERS"
                ? "Open only for selected users with Production role permission. Others see Coming Soon."
                : "All users see the Production — Coming Soon page in the sidebar."}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={launchLoading || launchBusy}
            onClick={() => { setSelectedUserIds(launchState?.feature.selectedUserIds || []); setShowSelectModal(true); }}
            className={button}
          >
            <Users size={15} />
            Launch to Selected Users
          </button>
          <button
            type="button"
            disabled={launchLoading || launchBusy}
            onClick={() => setShowLaunchAllConfirm(true)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-3.5 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
          >
            <Rocket size={15} />
            Launch All
          </button>
          {launchState?.feature.mode !== "DISABLED" && (
            <button
              type="button"
              disabled={launchLoading || launchBusy}
              onClick={() => void handleDisableFeature()}
              className={`${button} text-red-600`}
            >
              Revert to Coming Soon
            </button>
          )}
        </div>
      </div>
    </section>
    <section className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border p-5"><div><h2 className="text-lg font-semibold">Registered companies</h2><p className="mt-1 text-xs text-muted-foreground">Owners and workers are separate. Archived staff are excluded.</p></div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto"><div className="relative min-w-0 flex-1"><Search size={15} className="absolute left-3 top-3 text-muted-foreground" /><input aria-label="Search companies" placeholder="Company name, phone or ID" className={`${field} w-full pl-9 sm:w-64`} value={search} onChange={e => setSearch(e.target.value)} /></div><select aria-label="Company status" className={field} value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}><option value="all">All companies</option><option value="active">Active</option><option value="suspended">Suspended</option></select></div>
      </div>
      <div className="overflow-x-auto" aria-busy={loading}><table className="w-full min-w-[950px] text-left text-sm"><thead className="bg-secondary/40 text-xs text-muted-foreground"><tr>{["Company", "Owner", "Workers", "Storage", "Joined", "Status", "Actions"].map(label => <th key={label} className="px-5 py-3 font-medium">{label}</th>)}</tr></thead><tbody>
        {!overview && loading && <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">Loading companies…</td></tr>}
        {overview?.companies.map(company => <tr key={company.id} className="border-t border-border align-top"><td className="px-5 py-4"><p className="font-semibold">{company.name}</p><p className="mt-1 text-xs text-muted-foreground">{company.phone || "No phone added"}</p></td><td className="px-5 py-4">{company.owners.length ? company.owners.map(owner => <div key={owner.email} className="mb-1"><p>{owner.name}</p><p className="text-xs text-muted-foreground">{owner.email}</p></div>) : <span className="text-muted-foreground">No owner marked</span>}</td><td className="px-5 py-4"><p className="font-semibold">{company.workers}</p><p className="mt-1 text-xs text-muted-foreground">{company.activeWorkers} enabled</p></td><td className="px-5 py-4"><p className="whitespace-nowrap text-xs">{bytes(company.storageUsedBytes)} / {bytes(company.storageLimitBytes)}</p><progress className="mt-2 h-1.5 w-full accent-current text-primary" aria-label={`${company.name} storage usage`} max={Number(company.storageLimitBytes) || 1} value={Number(company.storageUsedBytes)} /></td><td className="whitespace-nowrap px-5 py-4 text-xs">{date(company.createdAt)}</td><td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs ${company.isSuspended ? "bg-red-500/10 text-red-600" : "bg-emerald-500/10 text-emerald-600"}`}>{company.isSuspended ? "Suspended" : "Active"}</span></td><td className="px-5 py-4"><div className="flex gap-2"><button className={button} onClick={() => { setSelected(company); setDetail(null); setStaffSearch(""); setStaffQuery(""); setStaffPage(1); }}>View team</button><button className={`${button} ${company.isSuspended ? "text-emerald-600" : "text-red-600"}`} onClick={() => { setError(""); setConfirmation(company); }}>{company.isSuspended ? "Reactivate" : "Suspend"}</button></div></td></tr>)}
        {overview && !overview.companies.length && <tr><td colSpan={7} className="p-10 text-center text-muted-foreground">No companies match your filters.</td></tr>}
      </tbody></table></div>
      {overview && <Pager page={overview.page} total={overview.total} size={overview.pageSize} busy={loading} onPage={setPage} />}
    </section>
    {selected && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"><section role="dialog" aria-modal="true" aria-labelledby="company-team-title" className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-2xl border border-border bg-card shadow-xl"><header className="flex items-start justify-between gap-4 border-b border-border p-5"><div><h2 id="company-team-title" className="text-lg font-bold">{selected.name} · Team</h2><p className="mt-1 text-xs text-muted-foreground">{selected.phone || "No phone"} · Joined {date(selected.createdAt)}</p>{selected.address && <p className="mt-1 text-xs text-muted-foreground">{selected.address}</p>}</div><button autoFocus aria-label="Close team" className={button} onClick={() => setSelected(null)}><X size={18} /></button></header><div className="overflow-y-auto p-5"><input className={`${field} mb-4 w-full`} aria-label="Search company staff" placeholder="Search name, email or role" value={staffSearch} onChange={e => setStaffSearch(e.target.value)} />
        {staffLoading ? <p className="p-8 text-center text-muted-foreground">Loading team…</p> : detail && detail.company.id === selected.id ? <><div className="overflow-x-auto"><table className="w-full min-w-[550px] text-left text-sm"><thead><tr>{["Member", "Role", "Department", "Account status"].map(label => <th className="pb-3 text-xs text-muted-foreground" key={label}>{label}</th>)}</tr></thead><tbody>{detail.members.map(member => <tr key={member.id} className="border-t border-border"><td className="py-3 pr-3"><p className="font-medium">{member.name}{member.isOwner && <span className="ml-2 rounded bg-primary/10 px-2 py-0.5 text-xs text-primary">Owner</span>}</p><p className="mt-1 text-xs text-muted-foreground">{member.email}</p></td><td className="py-3 pr-3">{member.roleTitle || member.role.replaceAll("_", " ")}</td><td className="py-3 pr-3">{member.departmentName || member.department || "—"}</td><td className="py-3">{detail.company.isSuspended ? "Company suspended" : member.isActive ? "Active" : "Inactive / invited"}</td></tr>)}</tbody></table>{!detail.members.length && <p className="py-8 text-center text-muted-foreground">No staff match your search.</p>}</div><Pager page={detail.page} total={detail.total} size={detail.pageSize} busy={staffLoading} onPage={setStaffPage} /></> : <p className="p-6 text-muted-foreground">Team details unavailable.</p>}
      </div></section></div>}
    {confirmation && <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"><section role="dialog" aria-modal="true" aria-labelledby="status-title" className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-card p-6 shadow-xl"><h2 id="status-title" className="text-lg font-bold">{confirmation.isSuspended ? "Reactivate" : "Suspend"} {confirmation.name}?</h2><p className="text-sm text-muted-foreground">{confirmation.isSuspended ? "Company access will resume. Individually inactive staff accounts will stay inactive." : "The owner and all staff will lose company access. Saved data will remain available when you reactivate the company."}</p>{error && <p role="alert" className="text-sm text-red-600">{error}</p>}<div className="flex justify-end gap-2"><button autoFocus className={button} disabled={saving} onClick={() => setConfirmation(null)}>Cancel</button><button className={`${button} ${confirmation.isSuspended ? "text-emerald-600" : "text-red-600"}`} disabled={saving} onClick={() => void changeStatus()}>{saving ? "Saving…" : confirmation.isSuspended ? "Reactivate company" : "Suspend company"}</button></div></section></div>}
    {showSelectModal && launchState && (
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
        <section role="dialog" aria-modal="true" aria-labelledby="select-launch-title" className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-2xl border border-border bg-card shadow-xl">
          <header className="flex items-start justify-between gap-4 border-b border-border p-5">
            <div>
              <h2 id="select-launch-title" className="text-lg font-bold">Launch Production to Selected Users</h2>
              <p className="mt-1 text-xs text-muted-foreground">Choose companies and users. Selected active users with Production role permission will receive “Production is now available”.</p>
            </div>
            <button type="button" className={button} onClick={() => setShowSelectModal(false)} aria-label="Close"><X size={18} /></button>
          </header>
          <div className="flex flex-wrap gap-2 border-b border-border p-4">
            <select aria-label="Filter by company" className={field} value={companyFilter} onChange={e => setCompanyFilter(e.target.value)}>
              <option value="ALL">All companies</option>
              {launchState.companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <input className={`${field} flex-1 min-w-[180px]`} placeholder="Search users by name or email…" value={userSearch} onChange={e => setUserSearch(e.target.value)} />
          </div>
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {launchState.companies
              .filter(c => companyFilter === "ALL" || c.id === companyFilter)
              .map(company => {
                const q = userSearch.trim().toLowerCase();
                const visibleUsers = company.users.filter(u => !q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q));
                if (!visibleUsers.length) return null;
                const companyUserIds = visibleUsers.map(u => u.id);
                const allSelected = companyUserIds.every(id => selectedUserIds.includes(id));
                return (
                  <div key={company.id} className="rounded-xl border border-border p-3">
                    <div className="mb-2 flex items-center justify-between gap-2 border-b border-border pb-2">
                      <span className="font-semibold text-sm">{company.name} {company.isSuspended && <span className="text-xs text-red-600">(Suspended)</span>}</span>
                      <button
                        type="button"
                        className="text-xs font-medium text-primary hover:underline"
                        onClick={() => {
                          if (allSelected) setSelectedUserIds(prev => prev.filter(id => !companyUserIds.includes(id)));
                          else setSelectedUserIds(prev => [...new Set([...prev, ...companyUserIds])]);
                        }}
                      >
                        {allSelected ? "Unselect all" : "Select all"}
                      </button>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {visibleUsers.map(u => {
                        const checked = selectedUserIds.includes(u.id);
                        return (
                          <label key={u.id} className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-xs ${checked ? "border-primary bg-primary/5" : "border-border"}`}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={e => {
                                if (e.target.checked) setSelectedUserIds(prev => [...new Set([...prev, u.id])]);
                                else setSelectedUserIds(prev => prev.filter(id => id !== u.id));
                              }}
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-semibold">{u.name} {u.isOwner && <span className="text-primary">(Owner)</span>}</p>
                              <p className="truncate text-muted-foreground">{u.email}</p>
                              <div className="mt-1 flex flex-wrap gap-1">
                                <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px]">{u.roleTitle || u.role}</span>
                                {!u.isActive && <span className="rounded bg-red-500/10 px-1.5 py-0.5 text-[10px] text-red-600">Inactive</span>}
                                {u.hasRolePermission
                                  ? <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-700">Role permitted</span>
                                  : <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-700">No Production role permission</span>}
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
          </div>
          <footer className="flex items-center justify-between gap-3 border-t border-border p-4">
            <span className="text-xs text-muted-foreground">{selectedUserIds.length} user(s) selected</span>
            <div className="flex gap-2">
              <button type="button" className={button} disabled={launchBusy} onClick={() => setShowSelectModal(false)}>Cancel</button>
              <button
                type="button"
                disabled={launchBusy || !selectedUserIds.length}
                onClick={() => void handleLaunchSelected()}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                <Check size={16} />
                {launchBusy ? "Launching…" : "Launch to Selected Users"}
              </button>
            </div>
          </footer>
        </section>
      </div>
    )}
    {showLaunchAllConfirm && (
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
        <section role="dialog" aria-modal="true" aria-labelledby="launch-all-title" className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-card p-6 shadow-xl">
          <h2 id="launch-all-title" className="text-lg font-bold">Launch Production to All Companies?</h2>
          <p className="text-sm text-muted-foreground">
            Production will open for all active users across all companies who have role permission to use Production, and they will receive the “Production is now available” notification.
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" className={button} disabled={launchBusy} onClick={() => setShowLaunchAllConfirm(false)}>Cancel</button>
            <button
              type="button"
              disabled={launchBusy}
              onClick={() => void handleLaunchAll()}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
            >
              <Rocket size={15} />
              {launchBusy ? "Launching…" : "Confirm Launch All"}
            </button>
          </div>
        </section>
      </div>
    )}
  </main>;
}
function Pager({ page, total, size, busy, onPage }: { page: number; total: number; size: number; busy: boolean; onPage: (page: number) => void }) {
  return <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-4 text-xs text-muted-foreground"><span>{total ? `${(page - 1) * size + 1}–${Math.min(page * size, total)} of ${total}` : "0 results"} · Page {page} of {Math.max(1, Math.ceil(total / size))}</span><div className="flex gap-2"><button className={button} disabled={busy || page <= 1} onClick={() => onPage(page - 1)}>Previous</button><button className={button} disabled={busy || page * size >= total} onClick={() => onPage(page + 1)}>Next</button></div></div>;
}
