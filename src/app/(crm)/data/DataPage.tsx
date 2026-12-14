"use client";

import { useLiveRefresh } from "@/components/RealtimeProvider";
import { RecordLocations } from "@/components/RecordLocations";
import type { LocationCompany } from "@/lib/location";
import { PageHelp } from "@/components/PageHelp";
import { type DataLastCall } from "@/components/DataRecordCall";
import { DataRecordCard } from "@/components/DataRecordCard";
import type { DataStatus } from "@/components/DataRecordStatus";
import { MoveToCampaign } from "@/components/MoveToCampaign";
import { downloadDataRecords } from "@/lib/data-export";
import { DataFolders } from "@/components/DataFolders";
import { BulkDataImportLink } from "@/components/BulkDataImportLink";
import { DashboardCalendar } from "@/components/DashboardCalendar";
import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Trash2, Download, Megaphone, ChevronLeft, ChevronRight } from "lucide-react";
import { ClientProfileForm } from "@/components/ClientProfileForm";
import { useAuth } from "@/components/AppShell";
import { hasUserPermission } from "@/lib/rbac";
import type { ProfileContact } from "@/lib/profile-contact";

interface DataRow {
  id: string; ownerId: string; leadId: string | null; lead: { id: string } | null; createdAt: string;
  canManage: boolean;
  owner: { name: string }; company: LocationCompany & { id: string; name: string; industry: string | null; city: string | null };
  payload: {
    status?: DataStatus;
    remark?: string;
    lastCall?: DataLastCall;
    service?: string; quotedAmount?: number | null; acceptedQuoteRef?: string | null; agreedScope?: string | null;
    contact?: ProfileContact | null;
    contacts?: ProfileContact[];
    primaryContactIndex?: number;
  };
}
export default function DataPage() {
  return <Suspense fallback={<p className="text-sm text-slate-500">Loading…</p>}><DataPageContent /></Suspense>;
}

function DataPageContent() {
  const { user } = useAuth();
  const [records, setRecords] = useState<DataRow[]>([]);
  const params = useSearchParams();
  const [selectedFolder, setFolderId] = useState<string | null>(null);
  const folderId = selectedFolder ?? params.get("folderId") ?? "";
  const [campaignRecords, setCampaignRecords] = useState<string[] | null>(null);
  const [loadedFilter, setLoadedFilter] = useState("");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [folderRefresh, setFolderRefresh] = useState(0);
  const [notice, setNotice] = useState("");
  const [pageInput, setPageInput] = useState("");
  const [rowsPerPage, setRowsPerPage] = useState(25);
  const [pagination, setPagination] = useState({ page: 1, filterKey: "" });
  const [contactChoices, setContactChoices] = useState<Record<string, number>>({});
  const load = useCallback(async (signal?: AbortSignal, background = false) => {
    if (signal?.aborted) return;
    if (!background) { setLoading(true); setRecords([]); }
    try {
      const res = await fetch(`/api/data?${new URLSearchParams({ search, ...(folderId ? { folderId } : {}) })}`, { signal, cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Unable to load data.");
      if (!signal?.aborted) { setRecords(json.records); setLoadedFilter(JSON.stringify([search, folderId])); setError(""); }
    } catch (error) {
      if (!signal?.aborted) setError(error instanceof Error ? error.message : "Unable to load data.");
    } finally { if (!signal?.aborted) setLoading(false); }
  }, [search, folderId]);
  useLiveRefresh(["data", "leads", "campaigns", "imports", "sheets", "team"], signal => load(signal, true));

  useEffect(() => { const controller = new AbortController(); void Promise.resolve().then(() => load(controller.signal)); return () => controller.abort(); }, [load]);
  async function deleteAll() {
    if (deleting || !window.confirm("Delete ALL Data records available to your account, across every folder? Search and folder filters do not limit this action.\n\nFolders, existing companies, contacts and promoted leads will be kept. This cannot be undone.")) return;
    setDeleting(true); setError(""); setNotice("");
    try {
      const res = await fetch("/api/data", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: true }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Unable to delete Data records.");
      setNotice(`${json.deletedRecords} Data records deleted.`); setFolderRefresh(current => current + 1);
      await load();
    } catch (error) { setError(error instanceof Error ? error.message : "Unable to delete Data records."); }
    finally { setDeleting(false); }
  }
  const filterKey = JSON.stringify([search, folderId]);
  const totalPages = Math.max(1, Math.ceil(records.length / rowsPerPage));
  const currentPage = pagination.filterKey === filterKey ? Math.min(pagination.page, totalPages) : 1;
  const pageNumbers = Array.from(new Set([1, totalPages, ...Array.from({ length: 5 }, (_, index) => currentPage - 2 + index)]))
    .filter(page => page >= 1 && page <= totalPages).sort((a, b) => a - b);
  const mobilePages = Array.from(new Set([1, totalPages, currentPage - 1, currentPage, currentPage + 1]))
    .filter(page => page >= 1 && page <= totalPages).sort((a, b) => a - b);
  const pageStart = (currentPage - 1) * rowsPerPage;
  const visibleRecords = records.slice(pageStart, pageStart + rowsPerPage);
  const changePage = (page: number) => setPagination({ page: Math.max(1, Math.min(page, totalPages)), filterKey });
  const resultsReady = !loading && !deleting && !error && loadedFilter === JSON.stringify([search, folderId]) && records.length > 0;
  return <div className="min-w-0 space-y-4 sm:space-y-6">
    {campaignRecords && <MoveToCampaign recordIds={campaignRecords} onClose={() => setCampaignRecords(null)} />}
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-2xl font-bold text-slate-900">Data<PageHelp page="data" /></h1><p className="text-sm text-slate-500">Save company, service and location details, then move matching records to Campaigns.</p></div>
      <div className="grid w-full grid-cols-1 gap-2 min-[380px]:grid-cols-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center [&>a]:min-h-11 [&>a]:justify-center [&>button]:min-h-11 [&>button]:justify-center"><BulkDataImportLink folderId={folderId} />{user && hasUserPermission(user, "leads:write") && <div className="min-w-0 [&>button]:min-h-11 [&>button]:w-full [&>button]:justify-center"><ClientProfileForm destination="data" onSaved={() => { void load(); }} /></div>}</div>
    </div>
    <DataFolders value={folderId} onChange={setFolderId} disabled={deleting} refreshKey={folderRefresh} onDeleted={(ids, count) => {
      setNotice(`${ids.length} folder(s) and ${count} Data records deleted.`);
      if (ids.includes(folderId)) setFolderId(""); else void load();
    }} />
    <input aria-label="Search data" type="search" placeholder="Search company, contact, phone, email or service…" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm" />
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-slate-500">{loadedFilter !== JSON.stringify([search, folderId]) || loading ? "Loading results…" : `${records.length} matching Data records`}</p>
      <div className="grid w-full grid-cols-1 gap-2 min-[380px]:grid-cols-2 sm:flex sm:w-auto sm:flex-wrap [&>a]:min-h-11 [&>a]:text-center [&>button]:min-h-11 [&>button]:justify-center">
        <button type="button" disabled={!resultsReady} onClick={() => downloadDataRecords(records)} className="min-[380px]:col-span-2 inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 disabled:opacity-50 sm:px-4 sm:py-2 sm:text-sm"><Download className="h-4 w-4" />Download filtered data ({resultsReady ? records.length : 0})</button>
        {user && hasUserPermission(user, "leads:write") && <button type="button" disabled={!resultsReady} onClick={() => setCampaignRecords(records.map(record => record.id))} className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-indigo-600 px-2 py-2 text-xs font-semibold text-white disabled:opacity-50 sm:gap-2 sm:px-4 sm:text-sm"><Megaphone className="h-4 w-4" />Move to campaign</button>}
        <Link href="/campaigns" className="inline-flex items-center justify-center whitespace-nowrap rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs font-semibold text-slate-700 sm:px-4 sm:text-sm">View campaigns</Link>
      </div>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-500 sm:border-0 sm:bg-transparent sm:p-0 sm:text-sm">
      <label className="flex items-center gap-2 whitespace-nowrap">Records per page
        <select aria-label="Records per page" value={rowsPerPage} onChange={event => { setRowsPerPage(Number(event.target.value)); changePage(1); }} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
          {[25, 50, 75, 100, 150].map(size => <option key={size} value={size}>{size}</option>)}
        </select>
      </label>
      <div className="flex items-center gap-3 sm:ml-auto">
        {user && hasUserPermission(user, "leads:write") && <button type="button" disabled={deleting} onClick={() => void deleteAll()} className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 disabled:opacity-50"><Trash2 className="h-3.5 w-3.5" />{deleting ? "Deleting…" : "Delete all"}</button>}
      </div>
      {resultsReady && <p className="w-full text-xs sm:order-last sm:w-auto" aria-live="polite">Showing {pageStart + 1}–{Math.min(pageStart + rowsPerPage, records.length)} of {records.length} records</p>}
    </div>
    {notice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</p>}
    {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
      <p>{error}</p>
      <button type="button" onClick={() => { void load(); }} className="mt-2 font-semibold underline">Retry</button>
    </div>}
    <RecordLocations title="Data" loading={loading || loadedFilter !== filterKey} records={error ? [] : records.map(record => ({ id: record.id, name: record.company.name, location: record.company, href: `/companies/${record.company.id}` }))} />
    {loading ? <p className="text-sm text-slate-500">Loading data…</p> : error && records.length === 0 ? null : records.length === 0 ? <p className="rounded-2xl border border-dashed p-10 text-center text-sm text-slate-500">{folderId ? "This folder has no matching data. Use Bulk Data Import to upload records." : "No data found. Add a data profile to get started."}</p> :
      <ul aria-label="Data records" className="space-y-3">
        {visibleRecords.map(record => (
          <DataRecordCard
            key={record.id}
            record={record}
            selectedContactIndex={contactChoices[record.id]}
            onContactChange={index => setContactChoices(current => ({ ...current, [record.id]: index }))}
            onStatusSaved={status => setRecords(current => current.map(row => row.id === record.id ? { ...row, payload: { ...row.payload, status } } : row))}
            onRemarkSaved={remark => setRecords(current => current.map(row => row.id === record.id ? { ...row, payload: { ...row.payload, remark } } : row))}
            onChanged={() => { setFolderRefresh(value => value + 1); void load(); }}
            onMoveToCampaign={() => setCampaignRecords([record.id])}
          />
        ))}
      </ul>}
    {resultsReady && <nav aria-label="Data records pagination" className="flex flex-col items-center justify-center gap-3">
      <div className="flex w-full items-center justify-between gap-2 sm:justify-center">
        <button type="button" disabled={currentPage === 1} onClick={() => changePage(currentPage - 1)} className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 disabled:opacity-40 sm:hidden"><ChevronLeft className="h-4 w-4" />Previous</button>
        <p className="whitespace-nowrap text-xs text-slate-500 sm:text-sm" aria-live="polite">Page {currentPage} of {totalPages}</p>
        <button type="button" disabled={currentPage === totalPages} onClick={() => changePage(currentPage + 1)} className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 disabled:opacity-40 sm:hidden">Next<ChevronRight className="h-4 w-4" /></button>
      </div>
      <div className="flex items-center justify-center gap-1 sm:hidden">
        {mobilePages.map((page, index) => <span key={page} className="inline-flex items-center gap-1">
          {index > 0 && page - mobilePages[index - 1] > 1 && <span aria-hidden="true" className="px-0.5 text-xs text-slate-500">…</span>}
          <button type="button" aria-label={`Go to page ${page}`} aria-current={currentPage === page ? "page" : undefined} onClick={() => changePage(page)} className={`flex h-10 min-w-9 items-center justify-center rounded-xl border px-2 text-xs font-semibold ${currentPage === page ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-200 bg-white text-slate-700"}`}>{page}</button>
        </span>)}
      </div>
      <div className="hidden flex-wrap items-center justify-center gap-2 sm:flex">
        <button type="button" disabled={currentPage === 1} onClick={() => changePage(1)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 disabled:opacity-40">First</button>
        <button type="button" disabled={currentPage === 1} onClick={() => changePage(currentPage - 1)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 disabled:opacity-40">Previous</button>
        {pageNumbers.map((page, index) => <span key={page} className="inline-flex items-center gap-2">
          {index > 0 && page - pageNumbers[index - 1] > 1 && <span aria-hidden="true" className="px-1 text-slate-500">…</span>}
          <button type="button" aria-label={`Go to page ${page}`} aria-current={currentPage === page ? "page" : undefined} onClick={() => changePage(page)} className={`min-w-10 rounded-lg border px-3 py-2 text-sm font-semibold ${currentPage === page ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>{page}</button>
        </span>)}
        <button type="button" disabled={currentPage === totalPages} onClick={() => changePage(currentPage + 1)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 disabled:opacity-40">Next</button>
        <button type="button" disabled={currentPage === totalPages} onClick={() => changePage(totalPages)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 disabled:opacity-40">Last</button>
      </div>
      <form className="flex w-full max-w-xs items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white p-2 text-xs sm:w-auto sm:max-w-none sm:border-0 sm:bg-transparent sm:p-0 sm:text-sm" onSubmit={event => {
        event.preventDefault();
        const targetPage = Number(pageInput);
        if (Number.isInteger(targetPage) && targetPage >= 1 && targetPage <= totalPages) { changePage(targetPage); setPageInput(""); }
      }}>
        <label htmlFor="data-page-jump" className="text-slate-500">Go to page</label>
        <input id="data-page-jump" type="number" inputMode="numeric" required min={1} max={totalPages} step={1} value={pageInput} onChange={event => setPageInput(event.target.value)} placeholder={String(currentPage)} className="min-w-0 w-20 rounded-lg border border-slate-200 bg-white px-3 py-2 text-center text-slate-700" />
        <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700">OK</button>
      </form>
    </nav>}
    <DashboardCalendar step="DATA" />
  </div>;
}
