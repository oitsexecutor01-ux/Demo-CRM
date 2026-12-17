"use client";

import { PageHelp } from "@/components/PageHelp";
import { SearchBox } from "@/components/SearchBox";

import { useCallback, useEffect, useState } from "react";
import { PlugZap, MessageSquare, Phone, ShieldCheck, Activity } from "lucide-react";
import { formatDateTime } from "@/lib/utils";

interface IntegrationStatusResponse {
  config: {
    whatsapp: {
      configured: boolean;
      mode: "LIVE" | "SANDBOX";
      webhookVerifyConfigured: boolean;
      signatureValidationConfigured: boolean;
    };
    aiCalling: {
      configured: boolean;
      mode: "LIVE" | "SANDBOX";
      webhookSecretConfigured: boolean;
    };
    oculixAi: {
      configured: boolean;
      mode: "LIVE" | "SANDBOX";
    };
  };
  logs: Array<{
    id: string;
    provider: string;
    eventType: string;
    externalId?: string | null;
    status: string;
    message: string;
    attempts: number;
    createdAt: string;
  }>;
  whatsappMessages: Array<{
    id: string;
    toPhone: string;
    templateName?: string | null;
    body: string;
    status: string;
    createdAt: string;
    company?: { name: string } | null;
  }>;
  aiCalls: Array<{
    id: string;
    phone: string;
    provider: string;
    status: string;
    summary: string;
    outcome?: string | null;
    createdAt: string;
    company?: { name: string } | null;
  }>;
}

export default function IntegrationsPage() {
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [data, setData] = useState<IntegrationStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const loadStatus = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch(`/api/integrations/status?${new URLSearchParams({ search })}`, { cache: "no-store", signal });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Unable to load integration logs.");
      if (!signal?.aborted) { setData(json); setError(""); }
    } catch (error) {
      if (!signal?.aborted) setError(error instanceof Error ? error.message : "Unable to load integration logs.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve().then(() => loadStatus(controller.signal));
    return () => controller.abort();
  }, [loadStatus]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Integrations & Activity Logs<PageHelp page="integrations" /></h1>
        <p className="text-sm text-slate-500">
          Monitor WhatsApp Business API, AI Calling, and Oculix AI webhook health (credentials stored server-side).
        </p>
      </div>

      <SearchBox value={search} onChange={setSearch} label="Search integration logs" placeholder="Company, phone, provider, event or message…" />
      {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
      {!data && error ? null : loading || !data ? (
        <div className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
                  <MessageSquare className="h-4 w-4 text-emerald-600" />
                  WhatsApp Business API
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    data.config.whatsapp.mode === "LIVE"
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-amber-50 text-amber-700"
                  }`}
                >
                  {data.config.whatsapp.mode}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Webhook: <code className="text-slate-700">/api/webhooks/whatsapp</code>
              </p>
              <a
                href="/whatsapp"
                className="inline-block text-xs font-semibold text-emerald-700 hover:underline"
              >
                Open WhatsApp Shared Inbox →
              </a>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Phone className="h-4 w-4 text-sky-600" />
                  AI Calling Provider
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    data.config.aiCalling.mode === "LIVE"
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-amber-50 text-amber-700"
                  }`}
                >
                  {data.config.aiCalling.mode}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Webhook: <code className="text-slate-700">/api/webhooks/ai-calling</code>
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
                  <ShieldCheck className="h-4 w-4 text-indigo-600" />
                  Oculix AI Webhook
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    data.config.oculixAi.mode === "LIVE"
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-amber-50 text-amber-700"
                  }`}
                >
                  {data.config.oculixAi.mode}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Webhook: <code className="text-slate-700">/api/webhooks/oculix</code>
              </p>
            </div>
          </div>

          {/* WhatsApp Messages & AI Calls */}
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
              <h2 className="text-base font-semibold text-slate-900">Recent WhatsApp Messages</h2>
              {data.whatsappMessages.length === 0 ? (
                <p className="text-sm text-slate-500">No WhatsApp messages sent yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {data.whatsappMessages.map((m) => (
                    <div key={m.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs">
                      <div className="flex justify-between font-semibold">
                        <span>
                          {m.toPhone} {m.company ? `• ${m.company.name}` : ""}
                        </span>
                        <span className="rounded bg-white px-2 py-0.5 text-[10px] border border-slate-200">
                          {m.status}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-700">{m.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
              <h2 className="text-base font-semibold text-slate-900">Recent AI Call Records</h2>
              {data.aiCalls.length === 0 ? (
                <p className="text-sm text-slate-500">No AI calls recorded yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {data.aiCalls.map((c) => (
                    <div key={c.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs">
                      <div className="flex justify-between font-semibold">
                        <span>
                          {c.phone} {c.company ? `• ${c.company.name}` : ""}
                        </span>
                        <span className="rounded bg-white px-2 py-0.5 text-[10px] border border-slate-200">
                          {c.status}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-700">{c.summary}</p>
                      {c.outcome && <p className="mt-0.5 text-emerald-700">Outcome: {c.outcome}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Integration Logs */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-indigo-600" />
              <h2 className="text-base font-semibold text-slate-900">Integration Activity Logs</h2>
            </div>
            {data.logs.length === 0 ? (
              <p className="text-sm text-slate-500">
                <PlugZap className="inline h-4 w-4 mr-1 text-slate-400" />
                No integration events logged yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Provider</th>
                      <th className="px-3 py-2">Event</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Message</th>
                      <th className="px-3 py-2">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.logs.map((l) => (
                      <tr key={l.id}>
                        <td className="px-3 py-2 font-semibold">{l.provider}</td>
                        <td className="px-3 py-2 text-slate-600">{l.eventType}</td>
                        <td className="px-3 py-2">
                          <span
                            className={`rounded px-1.5 py-0.5 font-semibold ${
                              l.status === "SUCCESS"
                                ? "bg-emerald-50 text-emerald-700"
                                : l.status === "FAILED"
                                ? "bg-rose-50 text-rose-700"
                                : "bg-amber-50 text-amber-700"
                            }`}
                          >
                            {l.status}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-slate-700">{l.message}</td>
                        <td className="px-3 py-2 text-slate-400">
                          {formatDateTime(l.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
