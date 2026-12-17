"use client";

import { useEffect, useState } from "react";
import { Repeat, Plus, Trash2 } from "lucide-react";
import { formatINR } from "@/lib/finance-format";

type Subscription = {
  id: string;
  name: string;
  amount: number;
  billingCycle: "WEEKLY" | "MONTHLY" | "YEARLY";
  nextBillingDate: string;
  categoryName: string;
  isActive: boolean;
};

export default function FinanceSubscriptionsPage() {
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [billingCycle, setBillingCycle] = useState<"WEEKLY" | "MONTHLY" | "YEARLY">("MONTHLY");
  const [nextBillingDate, setNextBillingDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [categoryName, setCategoryName] = useState("Software");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/finance/subscriptions", { cache: "no-store" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Unable to load subscriptions.");
        setSubscriptions(data.subscriptions || []);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unable to load subscriptions.");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/finance/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          amount: Number(amount),
          billingCycle,
          nextBillingDate,
          categoryName,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Unable to create subscription.");
      setSubscriptions((prev) => [...prev, data.subscription]);
      setName("");
      setAmount("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create subscription.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(sub: Subscription) {
    try {
      const res = await fetch(`/api/finance/subscriptions/${encodeURIComponent(sub.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !sub.isActive }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Unable to update subscription.");
      setSubscriptions((prev) => prev.map((s) => (s.id === sub.id ? data.subscription : s)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update subscription.");
    }
  }

  async function handleDelete(id: string) {
    try {
      const res = await fetch(`/api/finance/subscriptions/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Unable to delete subscription.");
      setSubscriptions((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete subscription.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white">
          <Repeat className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-slate-900">Subscriptions</h1>
          <p className="text-xs text-slate-500">Monitor recurring software, utilities, and vendor renewals.</p>
        </div>
      </div>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}

      <form onSubmit={handleCreate} className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:grid-cols-2 lg:grid-cols-6">
        <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Service name *" className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
        <input required type="number" min="1" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount *" className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
        <select value={billingCycle} onChange={(e) => setBillingCycle(e.target.value as Subscription["billingCycle"])} className="rounded-xl border border-slate-200 px-3 py-2 text-sm">
          <option value="MONTHLY">Monthly</option>
          <option value="YEARLY">Yearly</option>
          <option value="WEEKLY">Weekly</option>
        </select>
        <input type="date" required value={nextBillingDate} onChange={(e) => setNextBillingDate(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
        <input value={categoryName} onChange={(e) => setCategoryName(e.target.value)} placeholder="Category" className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
        <button type="submit" disabled={saving} className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">
          <Plus className="h-4 w-4" />
          {saving ? "Adding…" : "Add"}
        </button>
      </form>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {loading && <p className="text-sm text-slate-500">Loading subscriptions…</p>}
        {subscriptions.map((sub) => (
          <div key={sub.id} className={`rounded-2xl border bg-white p-5 shadow-xs ${sub.isActive ? "border-slate-200" : "border-slate-200 opacity-60"}`}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-semibold text-slate-900">{sub.name}</h2>
                <p className="text-xs text-slate-500">{sub.categoryName} · {sub.billingCycle}</p>
              </div>
              <button type="button" onClick={() => void handleDelete(sub.id)} aria-label={`Delete ${sub.name}`} className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-xl font-bold text-slate-900">{formatINR(sub.amount)}</p>
            <p className="mt-1 text-xs text-slate-500">Next billing: {new Date(sub.nextBillingDate).toLocaleDateString("en-IN")}</p>
            <button
              type="button"
              onClick={() => void toggleActive(sub)}
              className={`mt-4 w-full rounded-xl py-1.5 text-xs font-semibold ${sub.isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}
            >
              {sub.isActive ? "Active (Click to Pause)" : "Paused (Click to Resume)"}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
