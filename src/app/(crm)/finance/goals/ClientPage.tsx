"use client";

import { useEffect, useState } from "react";
import { Target, Plus, Trash2, CheckCircle2 } from "lucide-react";
import { formatINR } from "@/lib/finance-format";

type Goal = {
  id: string;
  title: string;
  targetAmount: number;
  currentAmount: number;
  deadline: string | null;
  status: "ACTIVE" | "COMPLETED";
};

export default function FinanceGoalsPage() {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [title, setTitle] = useState("");
  const [targetAmount, setTargetAmount] = useState("");
  const [currentAmount, setCurrentAmount] = useState("0");
  const [deadline, setDeadline] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/finance/goals", { cache: "no-store" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Unable to load goals.");
        setGoals(data.goals || []);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unable to load goals.");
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
      const res = await fetch("/api/finance/goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          targetAmount: Number(targetAmount),
          currentAmount: Number(currentAmount) || 0,
          deadline: deadline || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Unable to create goal.");
      setGoals((prev) => [data.goal, ...prev]);
      setTitle("");
      setTargetAmount("");
      setCurrentAmount("0");
      setDeadline("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create goal.");
    } finally {
      setSaving(false);
    }
  }

  async function addContribution(id: string, addAmount: number) {
    try {
      const res = await fetch(`/api/finance/goals/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ addAmount }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Unable to update goal.");
      setGoals((prev) => prev.map((g) => (g.id === id ? data.goal : g)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update goal.");
    }
  }

  async function handleDelete(id: string) {
    try {
      const res = await fetch(`/api/finance/goals/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Unable to delete goal.");
      setGoals((prev) => prev.filter((g) => g.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete goal.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white">
          <Target className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-slate-900">Financial Goals</h1>
          <p className="text-xs text-slate-500">Set savings targets and track progress.</p>
        </div>
      </div>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}

      <form onSubmit={handleCreate} className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:grid-cols-2 lg:grid-cols-5">
        <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Goal title *" className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
        <input required type="number" min="1" step="0.01" value={targetAmount} onChange={(e) => setTargetAmount(e.target.value)} placeholder="Target amount *" className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
        <input type="number" min="0" step="0.01" value={currentAmount} onChange={(e) => setCurrentAmount(e.target.value)} placeholder="Saved so far" className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
        <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
        <button type="submit" disabled={saving} className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">
          <Plus className="h-4 w-4" />
          {saving ? "Saving…" : "Add Goal"}
        </button>
      </form>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {loading && <p className="text-sm text-slate-500">Loading goals…</p>}
        {goals.map((goal) => {
          const pct = Math.min(100, Math.round((goal.currentAmount / Math.max(1, goal.targetAmount)) * 100));
          return (
            <div key={goal.id} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-slate-900">{goal.title}</h2>
                  {goal.deadline && (
                    <p className="text-xs text-slate-500">Target: {new Date(goal.deadline).toLocaleDateString("en-IN")}</p>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  {goal.status === "COMPLETED" && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3 w-3" /> Done
                    </span>
                  )}
                  <button type="button" onClick={() => void handleDelete(goal.id)} aria-label={`Delete ${goal.title}`} className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-indigo-600" style={{ width: `${pct}%` }} />
              </div>
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>{formatINR(goal.currentAmount)} / {formatINR(goal.targetAmount)}</span>
                <span className="font-semibold">{pct}%</span>
              </div>
              {goal.status !== "COMPLETED" && (
                <button
                  type="button"
                  onClick={() => void addContribution(goal.id, 1000)}
                  className="w-full rounded-xl border border-indigo-200 bg-indigo-50 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  + Add {formatINR(1000)}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
