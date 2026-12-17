"use client";

import { useEffect, useState } from "react";
import { PieChart } from "lucide-react";
import { formatINR } from "@/lib/finance-format";

type BreakdownItem = {
  id: string;
  name: string;
  type: "INCOME" | "EXPENSE";
  color: string;
  budgetLimit: number | null;
  total: number;
};

type Summary = {
  totalIncome: number;
  totalExpense: number;
  netBalance: number;
};

export default function FinanceAnalyticsPage() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [breakdown, setBreakdown] = useState<BreakdownItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/finance/summary", { cache: "no-store" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Unable to load analytics.");
        setSummary(data.summary);
        setBreakdown(data.categoryBreakdown || []);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unable to load analytics.");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) return <div className="p-6 text-sm text-slate-500">Loading Finance Analytics…</div>;

  const totalIncome = summary?.totalIncome ?? 0;
  const totalExpense = summary?.totalExpense ?? 0;
  const savingsRate = totalIncome > 0 ? Math.round(((totalIncome - totalExpense) / totalIncome) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white">
          <PieChart className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-slate-900">Finance Analytics</h1>
          <p className="text-xs text-slate-500">Category spending breakdown, budget utilization, and savings ratio.</p>
        </div>
      </div>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs text-slate-500">Total Income</p>
          <p className="mt-1 text-2xl font-bold text-emerald-600">{formatINR(totalIncome)}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs text-slate-500">Total Expenses</p>
          <p className="mt-1 text-2xl font-bold text-rose-600">{formatINR(totalExpense)}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs text-slate-500">Savings Rate</p>
          <p className="mt-1 text-2xl font-bold text-indigo-600">{savingsRate}%</p>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="mb-4 text-base font-semibold text-slate-900">Category Breakdown</h2>
        <div className="space-y-4">
          {breakdown.map((item) => {
            const base = item.budgetLimit || (item.type === "EXPENSE" ? Math.max(1, totalExpense) : Math.max(1, totalIncome));
            const pct = Math.min(100, Math.round((item.total / base) * 100));
            return (
              <div key={item.id} className="space-y-1.5">
                <div className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded-full" style={{ backgroundColor: item.color }} />
                    <span className="font-medium text-slate-900">{item.name}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">{item.type}</span>
                  </div>
                  <span className="font-semibold text-slate-700">
                    {formatINR(item.total)}
                    {item.budgetLimit ? ` / ${formatINR(item.budgetLimit)}` : ""}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: item.color }} />
                </div>
              </div>
            );
          })}
          {!breakdown.length && <p className="py-8 text-center text-sm text-slate-500">No category data available yet.</p>}
        </div>
      </div>
    </div>
  );
}
