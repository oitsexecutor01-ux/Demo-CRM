"use client";

import { useLiveRefresh } from "@/components/RealtimeProvider";

import { BulkDataImportLink } from "./BulkDataImportLink";
import { ClientProfileForm } from "./ClientProfileForm";
import { useAuth } from "./AppShell";
import { hasUserPermission } from "@/lib/rbac";
import type { ActionDataRecord } from "./DataRowActions";
import { DashboardCalendar } from "./DashboardCalendar";
import type { DataStatus } from "./DataRecordStatus";
import { DataRecordCard } from "./DataRecordCard";
import { PageHelp } from "@/components/PageHelp";
import { CampaignActions } from "./CampaignActions";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Download } from "lucide-react";
import { downloadDataRecords } from "@/lib/data-export";
import { profileContacts } from "@/lib/profile-contact";

type CampaignData = {
  campaign: { id: string; name: string; date: string; channel: string; status: string; notes: string; owner: { name: string } };
  records: (ActionDataRecord & { payload: ActionDataRecord["payload"] & { status?: DataStatus } })[];
};

export function CampaignDetail({ id }: { id: string }) {
  const { user } = useAuth();
  const router = useRouter();
  const [data, setData] = useState<CampaignData | null>(null);
  const [contactChoices, setContactChoices] = useState<Record<string, number>>({});
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useLiveRefresh(["campaigns", "data", "imports", "companies", "contacts", "team"], () => setRetry(value => value + 1));
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/campaigns/${encodeURIComponent(id)}`, { signal: controller.signal }).then(async res => {
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Unable to load campaign.");
      setData(json); setError("");
    }).catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [id, retry]);
  if (error) return <div className="space-y-4"><Link href="/campaigns" className="text-sm font-semibold text-indigo-600">← Campaigns</Link><p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error} <button type="button" onClick={() => setRetry(value => value + 1)} className="underline">Retry</button></p></div>;
  if (!data) return <p className="text-sm text-slate-500">Loading campaign…</p>;
  const { campaign, records } = data;
  const refresh = () => setRetry(value => value + 1);
  const query = search.trim().toLowerCase();
  const filtered = records.filter(record => [record.company.name, record.company.industry, record.company.city, record.company.website, record.payload.service, record.payload.agreedScope, record.owner.name, ...profileContacts(record.payload).flatMap(person => [person.name, person.jobTitle, person.phone, person.whatsappNumber, person.email])].join(" ").toLowerCase().includes(query));
  return <div className="space-y-6">
    <Link href="/campaigns" className="text-sm font-semibold text-indigo-600">← Campaigns</Link>
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3"><h1 className="break-words text-2xl font-bold text-slate-900">{campaign.name}<PageHelp page="campaign-detail" /></h1><span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">{campaign.status.replaceAll("_", " ")}</span></div>
      <p className="text-sm text-slate-600">{campaign.date.slice(0, 10).split("-").reverse().join("/")} · {campaign.channel.replaceAll("_", " ")} · Created by {campaign.owner.name}</p>
      {campaign.notes && <p className="whitespace-pre-wrap text-sm text-slate-600">{campaign.notes}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm font-semibold text-indigo-700">{records.length} campaign Data records</p><div className="flex flex-wrap items-center gap-2">{user && hasUserPermission(user, "leads:write") && <ClientProfileForm destination="data" campaignId={id} onSaved={() => setRetry(value => value + 1)} />}<BulkDataImportLink campaignId={id} /><CampaignActions campaign={campaign} onSaved={() => setRetry(value => value + 1)} onDeleted={() => router.push("/campaigns")} /></div></div>
    </section>
    <div className="flex flex-wrap items-center gap-3"><input aria-label="Search campaign data" type="search" placeholder="Search within this campaign…" value={search} onChange={event => setSearch(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm" /><button type="button" disabled={!filtered.length} onClick={() => downloadDataRecords(filtered, `campaign-${id}.csv`)} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 disabled:opacity-50"><Download className="h-4 w-4" />Download data ({filtered.length})</button></div>
    <p className="text-sm text-slate-500">Showing {filtered.length} of {records.length} records saved to this campaign.</p>
    {!records.length && <Link href="/data" className="inline-flex rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">Add records from Data →</Link>}
    {filtered.length ? (
      <ul aria-label="Campaign data records" className="space-y-3">
        {filtered.map(record => (
          <DataRecordCard
            key={record.id}
            record={record}
            campaignId={id}
            selectedContactIndex={contactChoices[record.id]}
            onContactChange={index => setContactChoices(current => ({ ...current, [record.id]: index }))}
            onStatusSaved={refresh}
            onRemarkSaved={refresh}
            onChanged={refresh}
          />
        ))}
      </ul>
    ) : <p className="rounded-xl border border-dashed p-6 text-center text-sm text-slate-500">No matching campaign data.</p>}
    <DashboardCalendar key={id} campaignId={id} />
  </div>;
}
