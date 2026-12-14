"use client";

import { CollapsibleFilters } from "@/components/CollapsibleFilters";

import { WorkDateCalendar } from "@/components/WorkDateCalendar";

import { useLiveRefresh } from "@/components/RealtimeProvider";

import { PushNotifications } from "@/components/PushNotifications";
import { PageHelp } from "@/components/PageHelp";
import { SearchBox } from "@/components/SearchBox";
import { matchesSearch } from "@/lib/search";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  BellRing,
  Volume2,
  CheckCircle2,
  Clock,
  Download,
  Plus,
} from "lucide-react";
import { useAuth } from "@/components/AppShell";
import { canEditWork } from "@/lib/work-permissions";
import { Modal } from "@/components/Modal";
import { playAlarmChime, prepareAlarmAudio, showBrowserNotification } from "@/lib/alarm";
import { formatInTimezone, toIstDateTimeInput } from "@/lib/timezone";
import { attendanceDate } from "@/lib/attendance";

import type { reminderDataOption } from "@/lib/reminder-data";

type DataOption = ReturnType<typeof reminderDataOption>;

interface ReminderRow {
  id: string;
  title: string;
  message?: string | null;
  companyName?: string | null;
  callPhone?: string | null;
  remindAt: string;
  minutesBefore: number;
  status: "PENDING" | "DELIVERED" | "SNOOZED" | "COMPLETED";
  targetType: "FOLLOW_UP" | "APPOINTMENT" | "CUSTOM";
  deliveredAt?: string | null;
  user: { id: string; name: string };
}

export default function RemindersPage() {
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [date, setDate] = useState(() => attendanceDate());
  const [error, setError] = useState("");
  const sequence = useRef(0);
  const [reminders, setReminders] = useState<ReminderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");

  const [alarmMessage, setAlarmMessage] = useState<string | null>(null);

  // Create custom reminder modal
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState("");
  const dataRequest = useRef(0);
  const [selectedData, setSelectedData] = useState<DataOption | null>(null);
  const [dataSearch, setDataSearch] = useState("");
  const [dataOptions, setDataOptions] = useState<DataOption[]>([]);
  const [dataStatus, setDataStatus] = useState<"loading" | "ready" | "error">("loading");
  const dataResults = dataOptions.filter(record => matchesSearch(dataSearch,
    record.name, record.contactName, record.callPhone, record.city, record.owner));
  const [message, setMessage] = useState("");
  const [remindAt, setRemindAt] = useState("");
  const [createError, setCreateError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Reschedule modal
  const [rescheduleTarget, setRescheduleTarget] = useState<ReminderRow | null>(null);
  const [newRemindAt, setNewRemindAt] = useState("");
  const [rescheduleError, setRescheduleError] = useState("");

  const loadReminders = useCallback(async () => {
    const requestId = ++sequence.current;
    try {
      const params = new URLSearchParams({ date });
      if (statusFilter) params.set("status", statusFilter);
      const res = await fetch(`/api/reminders?${params.toString()}`, { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Unable to load reminders.");
      if (requestId === sequence.current) { setReminders(json.reminders || []); setError(""); }
    } catch (err) {
      if (requestId === sequence.current) setError(err instanceof Error ? err.message : "Unable to load reminders.");
    } finally {
      if (requestId === sequence.current) setLoading(false);
    }
  }, [date, statusFilter]);
  useLiveRefresh(["reminders", "follow-ups", "team"], () => loadReminders());


  useEffect(() => {
    void Promise.resolve().then(() => loadReminders());
  }, [loadReminders]);

  const openCreate = async () => {
    const requestId = ++dataRequest.current;
    setCreateError("");
    setSelectedData(null);
    setDataSearch("");
    setDataStatus("loading");
    setRemindAt(toIstDateTimeInput(new Date(Date.now() + 15 * 60 * 1000)));
    setCreateOpen(true);
    try {
      const response = await fetch("/api/data?view=reminder-picker", { cache: "no-store" });
      if (!response.ok) throw new Error("Unable to load Data records.");
      const { records } = await response.json();
      if (requestId !== dataRequest.current) return;
      setDataOptions(records);
      setDataStatus("ready");
    } catch {
      if (requestId === dataRequest.current) setDataStatus("error");
    }
  };

  const handleTestAlarm = async () => {
    setError("");
    await prepareAlarmAudio();
    const played = playAlarmChime();
    try {
      await showBrowserNotification("Test Alarm — OITS CRM", "This is a reminder alarm preview.");
      const res = await fetch("/api/reminders/test-alarm", { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Failed to log test alarm.");
      setAlarmMessage(played ? "Test alarm logged and chime played." : "Test alarm logged. Browser audio wasn’t available.");
      void loadReminders();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to trigger test alarm.");
    }
  };

  const handleAction = async (
    id: string,
    action: "COMPLETE" | "SNOOZE",
    snoozeMinutes = 10
  ) => {
    setError("");
    try {
      const res = await fetch(`/api/reminders/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, snoozeMinutes }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Unable to update reminder.");
      void loadReminders();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update reminder.");
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setCreateError("");
    try {
      const res = await fetch("/api/reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, message: message || null, remindAt, minutesBefore: 5, dataRecordId: selectedData?.id }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCreateError(json.error || "Unable to schedule reminder.");
        return;
      }
      setCreateOpen(false);
      setTitle("");
      setMessage("");
      void loadReminders();
    } catch {
      setCreateError("Network error while scheduling reminder.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget || submitting) return;
    setSubmitting(true);
    setRescheduleError("");
    try {
      const res = await fetch(`/api/reminders/${rescheduleTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "RESCHEDULE", newRemindAt }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRescheduleError(json.error || "Unable to reschedule reminder.");
        return;
      }
      setRescheduleTarget(null);
      void loadReminders();
    } catch {
      setRescheduleError("Network error while rescheduling reminder.");
    } finally {
      setSubmitting(false);
    }
  };

  const visibleRows = reminders.filter(row => attendanceDate(new Date(row.remindAt)) === date && matchesSearch(search, row.title, row.message, row.companyName, row.user.name, row.status, row.targetType, row.remindAt));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Reminders & Background Worker<PageHelp page="reminders" /></h1>
          <p className="text-sm text-slate-500">
            Server-scheduled reminders (default 5 min before) with Test Alarm, Snooze, and .ics export.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleTestAlarm}
            className="inline-flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition"
          >
            <Volume2 className="h-4 w-4" />
            Test Alarm
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition"
          >
            <Plus className="h-4 w-4" />
            New Reminder
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 px-4 py-3 text-xs text-indigo-800 flex flex-wrap items-center justify-between gap-2">
        <span>Follow-up and personal reminders</span>
        {alarmMessage && <span className="font-semibold text-emerald-700">{alarmMessage}</span>}
      </div>

      <PushNotifications />

      <CollapsibleFilters date={date} activeCount={[statusFilter, search].filter(Boolean).length}>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-xs font-semibold text-slate-600">Reminder date (IST)
          <input type="date" required value={date} onChange={event => { if (event.target.value) setDate(event.target.value); }} className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900" />
        </label>
        <button type="button" onClick={() => setDate(attendanceDate())} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Today</button>
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5">
        {[
          { key: "", label: "All" },
          { key: "PENDING", label: "Scheduled" },
          { key: "DELIVERED", label: "Delivered / Due" },
          { key: "COMPLETED", label: "Completed" },
        ].map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setStatusFilter(f.key)}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
              statusFilter === f.key
                ? "bg-indigo-600 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

        <div className="mt-4"><SearchBox value={search} onChange={setSearch} label="Search reminders" placeholder="Title, message, owner or status…" /></div>
      </CollapsibleFilters>

      <WorkDateCalendar resource="reminders" label="Reminders" date={date} onChange={setDate} filters={new URLSearchParams(statusFilter ? { status: statusFilter } : {}).toString()} />


      {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}<button type="button" onClick={() => void loadReminders()} className="ml-3 underline">Retry</button></p>}

      {loading ? (
        <div className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ) : visibleRows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-14 text-center">
          <BellRing className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-2 text-sm font-medium text-slate-700">No reminders found</p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleRows.map((r) => (
            <div
              key={r.id}
              className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-slate-900">{r.title}</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      r.status === "COMPLETED"
                        ? "bg-emerald-50 text-emerald-700"
                        : r.status === "DELIVERED"
                        ? "bg-amber-50 text-amber-700"
                        : "bg-indigo-50 text-indigo-700"
                    }`}
                  >
                    {r.status}
                  </span>
                </div>
                {r.message && <p className="text-xs text-slate-600">{r.message}</p>}
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                    <Clock className="h-3.5 w-3.5 text-slate-400" />
                    {formatInTimezone(r.remindAt)} IST
                  </span>
                  <span>Offset: {r.minutesBefore}m before</span>
                  <span>Owner: {r.user.name}</span>
                  {r.companyName && <span>{r.companyName}</span>}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {r.callPhone && (
                  <a href={`tel:+${r.callPhone}`} className="rounded-xl border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-700">
                    Call
                  </a>
                )}
                <a
                  href={`/api/reminders/${r.id}/ics`}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  .ics
                </a>
                {r.status !== "COMPLETED" && canEditWork(user, r.user.id) && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleAction(r.id, "COMPLETE")}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Complete
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAction(r.id, "SNOOZE", 10)}
                      className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Snooze 10m
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRescheduleError("");
                        setRescheduleTarget(r);
                        setNewRemindAt(toIstDateTimeInput(r.remindAt));
                      }}
                      className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      Reschedule
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={createOpen} onClose={() => { if (!submitting) setCreateOpen(false); }} title="New Custom Reminder (IST)">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Title *</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Message</label>
            <input
              type="text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
            />
          </div>
          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold text-slate-700">Data record (optional)</legend>
            {selectedData ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-2 text-sm">
                <div>
                  <p className="font-medium">{selectedData.name}</p>
                  <p className="text-xs text-slate-600">
                    {selectedData.callPhone ? [selectedData.contactName, `+${selectedData.callPhone}`].filter(Boolean).join(" · ") : "No phone number saved on this record."}
                  </p>
                </div>
                <button type="button" disabled={submitting} onClick={() => setSelectedData(null)} className="text-xs font-semibold text-indigo-700">Clear selection</button>
              </div>
            ) : (
              <>
                <SearchBox value={dataSearch} onChange={setDataSearch} label="Search Data records" placeholder="Company, contact or phone…" />
                {dataStatus === "loading" && <p role="status" className="text-xs text-slate-600">Loading Data records…</p>}
                {dataStatus === "error" && <p role="status" className="text-xs text-slate-600">Data records unavailable.</p>}
                {dataStatus === "ready" && (
                  dataResults.length ? (
                    <>
                      <ul aria-label="Data records" className="max-h-40 overflow-y-auto rounded-xl border border-slate-200">
                        {dataResults.slice(0, 25).map(record => (
                          <li key={record.id} className="border-b border-slate-100 last:border-0">
                            <button type="button" disabled={submitting} onClick={() => setSelectedData(record)} className="w-full px-3 py-2 text-left text-sm hover:bg-indigo-50 focus-visible:bg-indigo-50">
                              <span className="block font-medium">{record.name}</span>
                              <span className="block text-xs text-slate-600">
                                {[record.contactName, record.callPhone && `+${record.callPhone}`, record.city, record.owner].filter(Boolean).join(" · ")}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                      {dataResults.length > 25 && <p className="text-xs text-slate-600">Showing 25 of {dataResults.length} records. Refine your search to narrow the list.</p>}
                    </>
                  ) : <p role="status" className="text-xs text-slate-600">No matching Data records.</p>
                )}
              </>
            )}
          </fieldset>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Remind At (IST) *
            </label>
            <input
              type="datetime-local"
              value={remindAt}
              onChange={(e) => setRemindAt(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
              required
            />
          </div>
          {createError && <p role="alert" className="text-xs font-medium text-rose-600">{createError}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setCreateOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {submitting ? "Scheduling…" : "Schedule"}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(rescheduleTarget)}
        onClose={() => { if (!submitting) setRescheduleTarget(null); }}
        title="Reschedule Reminder (IST)"
      >
        <form onSubmit={handleReschedule} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              New Reminder Time (IST)
            </label>
            <input
              type="datetime-local"
              value={newRemindAt}
              onChange={(e) => setNewRemindAt(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
              required
            />
          </div>
          {rescheduleError && <p role="alert" className="text-xs font-medium text-rose-600">{rescheduleError}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setRescheduleTarget(null)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {submitting ? "Saving…" : "Save Time"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
