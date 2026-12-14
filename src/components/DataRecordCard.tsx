"use client";

import { useId } from "react";
import { ChevronDown } from "lucide-react";
import { profileContacts, primaryProfileContact } from "@/lib/profile-contact";
import { formatCurrency, formatDate } from "@/lib/utils";
import { DataRecordStatus, type DataStatus } from "./DataRecordStatus";
import { DataRecordRemark } from "./DataRecordRemark";
import { DataRowActions, type ActionDataRecord } from "./DataRowActions";

type Props = {
  record: ActionDataRecord & { payload: { status?: DataStatus } };
  selectedContactIndex?: number;
  onContactChange: (index: number) => void;
  onStatusSaved: (status: DataStatus) => void;
  onRemarkSaved: (remark: string) => void;
  onChanged: () => void;
  onMoveToCampaign?: () => void;
  campaignId?: string;
};

export function DataRecordCard({
  record, selectedContactIndex, onContactChange, onStatusSaved, onRemarkSaved,
  onChanged, onMoveToCampaign, campaignId,
}: Props) {
  const contactSelectId = useId();
  const { company, payload } = record;
  const people = profileContacts(payload);
  const primaryContact = primaryProfileContact(payload);
  const primaryIndex = payload.primaryContactIndex ?? 0;
  const contactIndex = selectedContactIndex ?? primaryIndex;
  const contact = people[contactIndex] ?? primaryContact;

  return (
    <li>
      <details className="group rounded-xl border border-slate-200 bg-white shadow-sm open:border-indigo-200">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600 group-open:rounded-b-none sm:px-5 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0">
            <span className="block wrap-break-word font-semibold text-slate-900">{company.name}</span>
            <span className="mt-0.5 block wrap-break-word text-sm text-slate-600">{primaryContact?.name || "No contact name"}</span>
          </span>
          <ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0 text-slate-500 group-open:rotate-180" />
        </summary>
        <div className="space-y-4 border-t border-slate-100 px-4 py-4 sm:px-5">
          <dl className="grid grid-cols-2 items-start gap-x-4 gap-y-3 text-sm lg:grid-cols-3 lg:gap-x-6 [&_dt]:mb-1 [&_dt]:text-xs [&_dt]:font-semibold [&_dt]:text-slate-500 [&_dd]:wrap-break-word [&_dd]:text-slate-800">
            <div className="min-w-0">
              <dt>Industry / City</dt>
              <dd>{[company.industry, company.city].filter(Boolean).join(" · ") || "—"}</dd>
              {company.website && <dd className="mt-1 text-xs">{company.website}</dd>}
            </div>
            <div className="min-w-0">
              <dt>{people.length > 1 ? <label htmlFor={contactSelectId}>Contact person · {people.length} people</label> : "Contact person"}</dt>
              <dd>
                {people.length > 1 ? (
                  <select id={contactSelectId} value={people[contactIndex] ? contactIndex : primaryIndex} onChange={event => onContactChange(Number(event.target.value))} className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs">
                    {people.map((person, index) => <option key={index} value={index}>{person.name}{person.jobTitle ? ` · ${person.jobTitle}` : ""}{index === primaryIndex ? " · Primary" : ""}</option>)}
                  </select>
                ) : [contact?.name, contact?.jobTitle].filter(Boolean).join(" · ") || "—"}
              </dd>
            </div>
            <div className="min-w-0">
              <dt>Phone / Email</dt>
              <dd>{contact?.phone || contact?.whatsappNumber || "—"}</dd>
              {contact?.whatsappNumber && contact.whatsappNumber !== contact.phone && <dd>WhatsApp {contact.whatsappNumber}</dd>}
              <dd>{contact?.email?.trim() || "—"}</dd>
            </div>
            <div className="min-w-0">
              <dt>Service / Quote</dt>
              <dd>{payload.service || "—"}</dd>
              <dd>{formatCurrency(payload.quotedAmount)}{payload.acceptedQuoteRef ? ` · ${payload.acceptedQuoteRef}` : ""}</dd>
              {payload.agreedScope && <dd className="whitespace-pre-wrap">{payload.agreedScope}</dd>}
            </div>
            <div className="min-w-0">
              <dt>Owner / Date</dt>
              <dd>{record.owner.name}</dd>
              <dd>{formatDate(record.createdAt)}</dd>
            </div>
            <div className="min-w-0">
              <dt>Status</dt>
              <dd className="[&>div]:min-w-0"><DataRecordStatus id={record.id} companyName={company.name} value={payload.status ?? null} canManage={record.canManage} onSaved={onStatusSaved} /></dd>
            </div>
            <div className="col-span-full min-w-0">
              <dt>Remark</dt>
              <dd className="[&>div]:w-full [&>p]:min-w-0 [&>p]:max-w-none"><DataRecordRemark id={record.id} companyName={company.name} value={payload.remark ?? ""} canManage={record.canManage} onSaved={onRemarkSaved} /></dd>
            </div>
          </dl>
          <div className="border-t border-slate-100 pt-4">
            <DataRowActions record={record} contact={contact} campaignId={campaignId} onChanged={onChanged} onMoveToCampaign={onMoveToCampaign} />
          </div>
        </div>
      </details>
    </li>
  );
}
