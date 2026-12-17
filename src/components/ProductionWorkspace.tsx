"use client";

import { useState } from "react";
import { Factory, Plus, Trash2, Search, CheckCircle2, Clock, AlertCircle, PackageCheck } from "lucide-react";

export type ProductionOrderItem = {
  id: string;
  batchCode: string;
  productName: string;
  quantity: number;
  unit: string;
  status: "PLANNED" | "IN_PROGRESS" | "QUALITY_CHECK" | "COMPLETED";
  assignedLine: string;
  dueDate: string | null;
  notes: string;
  createdAt: string;
  createdBy: { id: string; name: string; email: string };
};

const STATUS_META: Record<ProductionOrderItem["status"], { label: string; badge: string }> = {
  PLANNED: { label: "Planned", badge: "bg-slate-100 text-slate-700" },
  IN_PROGRESS: { label: "In Progress", badge: "bg-indigo-100 text-indigo-700" },
  QUALITY_CHECK: { label: "Quality Check", badge: "bg-amber-100 text-amber-800" },
  COMPLETED: { label: "Completed", badge: "bg-emerald-100 text-emerald-700" },
};

export function ProductionWorkspace({
  initialOrders,
  canWrite,
}: {
  initialOrders: ProductionOrderItem[];
  canWrite: boolean;
}) {
  const [orders, setOrders] = useState<ProductionOrderItem[]>(initialOrders);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const [batchCode, setBatchCode] = useState("");
  const [productName, setProductName] = useState("");
  const [quantity, setQuantity] = useState("100");
  const [unit, setUnit] = useState("units");
  const [assignedLine, setAssignedLine] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");

  const filtered = orders.filter((order) => {
    const matchesStatus = statusFilter === "ALL" || order.status === statusFilter;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      order.batchCode.toLowerCase().includes(q) ||
      order.productName.toLowerCase().includes(q) ||
      order.assignedLine.toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  const counts = {
    PLANNED: orders.filter((o) => o.status === "PLANNED").length,
    IN_PROGRESS: orders.filter((o) => o.status === "IN_PROGRESS").length,
    QUALITY_CHECK: orders.filter((o) => o.status === "QUALITY_CHECK").length,
    COMPLETED: orders.filter((o) => o.status === "COMPLETED").length,
  };

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!canWrite) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/production", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          batchCode,
          productName,
          quantity: Number(quantity) || 1,
          unit,
          assignedLine,
          dueDate: dueDate ? new Date(dueDate).toISOString() : null,
          notes,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Unable to create production order.");
      setOrders((prev) => [data.order, ...prev]);
      setBatchCode("");
      setProductName("");
      setQuantity("100");
      setUnit("units");
      setAssignedLine("");
      setDueDate("");
      setNotes("");
      setShowForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create production order.");
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusChange(id: string, status: ProductionOrderItem["status"]) {
    if (!canWrite) return;
    setError("");
    try {
      const res = await fetch(`/api/production/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Unable to update status.");
      setOrders((prev) => prev.map((o) => (o.id === id ? data.order : o)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update status.");
    }
  }

  async function handleDelete(id: string) {
    if (!canWrite) return;
    setError("");
    try {
      const res = await fetch(`/api/production/${encodeURIComponent(id)}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Unable to delete production order.");
      setOrders((prev) => prev.filter((o) => o.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete production order.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <Factory className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Production</h1>
            <p className="text-xs text-slate-500">
              Manage production batches, assembly lines, and quality checkpoints.
            </p>
          </div>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            {showForm ? "Close Form" : "New Production Batch"}
          </button>
        )}
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Planned</span>
            <Clock className="h-4 w-4 text-slate-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{counts.PLANNED}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>In Progress</span>
            <Factory className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{counts.IN_PROGRESS}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Quality Check</span>
            <AlertCircle className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{counts.QUALITY_CHECK}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Completed</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{counts.COMPLETED}</p>
        </div>
      </div>

      {showForm && canWrite && (
        <form onSubmit={handleCreate} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">Create Production Batch</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Batch Code *</label>
              <input
                required
                value={batchCode}
                onChange={(e) => setBatchCode(e.target.value)}
                placeholder="e.g. PROD-2026-001"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Product Name *</label>
              <input
                required
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="e.g. Packaging Carton A"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Quantity *</label>
                <input
                  required
                  type="number"
                  min={1}
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Unit</label>
                <input
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Assigned Line</label>
              <input
                value={assignedLine}
                onChange={(e) => setAssignedLine(e.target.value)}
                placeholder="e.g. Line B / Warehouse 2"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Target Due Date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Notes</label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional instructions"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? "Saving…" : "Create Batch"}
            </button>
          </div>
        </form>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
          <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search batch, product, or line…"
              className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
          >
            <option value="ALL">All Statuses</option>
            <option value="PLANNED">Planned</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="QUALITY_CHECK">Quality Check</option>
            <option value="COMPLETED">Completed</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Batch</th>
                <th className="px-4 py-3 font-medium">Product</th>
                <th className="px-4 py-3 font-medium">Quantity</th>
                <th className="px-4 py-3 font-medium">Line</th>
                <th className="px-4 py-3 font-medium">Status</th>
                {canWrite && <th className="px-4 py-3 font-medium text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((order) => (
                <tr key={order.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-semibold text-slate-900">{order.batchCode}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{order.productName}</div>
                    {order.notes && <div className="text-xs text-slate-500">{order.notes}</div>}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {order.quantity.toLocaleString("en-IN")} {order.unit}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{order.assignedLine || "—"}</td>
                  <td className="px-4 py-3">
                    {canWrite ? (
                      <select
                        value={order.status}
                        onChange={(e) =>
                          void handleStatusChange(order.id, e.target.value as ProductionOrderItem["status"])
                        }
                        aria-label={`Status for ${order.batchCode}`}
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${STATUS_META[order.status].badge}`}
                      >
                        <option value="PLANNED">Planned</option>
                        <option value="IN_PROGRESS">In Progress</option>
                        <option value="QUALITY_CHECK">Quality Check</option>
                        <option value="COMPLETED">Completed</option>
                      </select>
                    ) : (
                      <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_META[order.status].badge}`}>
                        {STATUS_META[order.status].label}
                      </span>
                    )}
                  </td>
                  {canWrite && (
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => void handleDelete(order.id)}
                        aria-label={`Delete ${order.batchCode}`}
                        className="inline-flex items-center rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {!filtered.length && (
                <tr>
                  <td colSpan={canWrite ? 6 : 5} className="px-4 py-12 text-center text-slate-500">
                    <PackageCheck className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                    No production batches found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
