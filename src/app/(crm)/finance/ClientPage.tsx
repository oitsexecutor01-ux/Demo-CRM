"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Wallet, TrendingUp, TrendingDown, Target, Repeat, ArrowRight, Plus } from "lucide-react";
import { formatINR } from "@/lib/finance-format";

type SummaryData = {
  summary: {
    totalIncome: number;
    totalExpense: number;
    netBalance: number;
    transactionCount: number;
    activeGoalsCount: number;
    activeSubscriptionsCount: number;
    monthlySubscriptionCost: number;
  };
  recentTransactions: {
    id: string;
    type: "INCOME" | "EXPENSE";
    amount: number;
    description: string;
    date: string;
    paymentMethod: string;
    category: { id: string; name: string; color: string } | null;
  }[];
  goals: { id: string; title: string; targetAmount: number; currentAmount: number; status: "ACTIVE" | "COMPLETED" }[];
  categoryBreakdown: { id: string; name: string; type: "INCOME" | "EXPENSE"; color: string; total: number; budgetLimit: number | null }[];
};

export default function FinanceDashboardPage() {
  const [data, setData] = useState<SummaryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const res = await fetch("/api/finance/summary", { cache: "no-store", signal: controller.signal });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || "Unable to load finance summary.");
        if (!controller.signal.aborted) setData(json);
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Unable to load finance summary.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, []);

  if (loading) return <div className="p-6 text-sm text-slate-500">Loading Finance Dashboard…</div>;

  const s = data?.summary;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <Wallet className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Finance Dashboard</h1>
            <p className="text-xs text-slate-500">Track company income, expenses, budgets, goals, and subscriptions.</p>
          </div>
        </div>
        <Link
          href="/finance/transactions"
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          Add Transaction
        </Link>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Net Balance</span>
            <Wallet className="h-4 w-4 shrink-0 text-indigo-600" />
          </div>
          <p className="mt-2 truncate text-lg font-bold text-slate-900 sm:text-2xl">{formatINR(s?.netBalance ?? 0)}</p>
          <p className="mt-1 text-[11px] text-slate-500 sm:text-xs">{s?.transactionCount ?? 0} total transactions</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Income</span>
            <TrendingUp className="h-4 w-4 shrink-0 text-emerald-600" />
          </div>
          <p className="mt-2 truncate text-lg font-bold text-emerald-700 sm:text-2xl">{formatINR(s?.totalIncome ?? 0)}</p>
          <p className="mt-1 text-[11px] text-slate-500 sm:text-xs">Recorded inflows</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Expenses</span>
            <TrendingDown className="h-4 w-4 shrink-0 text-rose-600" />
          </div>
          <p className="mt-2 truncate text-lg font-bold text-rose-600 sm:text-2xl">{formatINR(s?.totalExpense ?? 0)}</p>
          <p className="mt-1 text-[11px] text-slate-500 sm:text-xs">Recorded outflows</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Monthly Subscriptions</span>
            <Repeat className="h-4 w-4 shrink-0 text-amber-600" />
          </div>
          <p className="mt-2 truncate text-lg font-bold text-slate-900 sm:text-2xl">{formatINR(s?.monthlySubscriptionCost ?? 0)}</p>
          <p className="mt-1 text-[11px] text-slate-500 sm:text-xs">{s?.activeSubscriptionsCount ?? 0} active recurring</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Recent Transactions</h2>
            <Link href="/finance/transactions" className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline">
              View all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {(data?.recentTransactions ?? []).map((tx) => (
              <div key={tx.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium text-slate-900">{tx.description}</p>
                  <p className="text-xs text-slate-500">
                    {tx.category?.name || "Uncategorized"} · {tx.paymentMethod} · {new Date(tx.date).toLocaleDateString("en-IN")}
                  </p>
                </div>
                <span className={`shrink-0 font-semibold ${tx.type === "INCOME" ? "text-emerald-600" : "text-rose-600"}`}>
                  {tx.type === "INCOME" ? "+" : "-"}
                  {formatINR(tx.amount)}
                </span>
              </div>
            ))}
            {!(data?.recentTransactions.length) && (
              <p className="py-8 text-center text-sm text-slate-500">No transactions yet. Add your first transaction.</p>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-base font-semibold text-slate-900">
              <Target className="h-4 w-4 text-indigo-600" />
              Savings Goals
            </h2>
            <Link href="/finance/goals" className="text-xs font-semibold text-indigo-600 hover:underline">
              Manage
            </Link>
          </div>
          <div className="space-y-4">
            {(data?.goals ?? []).slice(0, 4).map((goal) => {
              const pct = Math.min(100, Math.round((goal.currentAmount / Math.max(1, goal.targetAmount)) * 100));
              return (
                <div key={goal.id} className="space-y-1.5">
                  <div className="flex justify-between text-xs font-medium">
                    <span className="truncate text-slate-800">{goal.title}</span>
                    <span className="text-slate-500">{pct}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-indigo-600" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="text-[11px] text-slate-500">
                    {formatINR(goal.currentAmount)} of {formatINR(goal.targetAmount)}
                  </p>
                </div>
              );
            })}
            {!(data?.goals.length) && (
              <p className="py-8 text-center text-sm text-slate-500">No goals created yet.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
