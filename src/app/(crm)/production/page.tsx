import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { getAuthenticatedUser } from "@/lib/auth";
import { getProductionAccessForUser } from "@/lib/feature-launch";
import { prisma } from "@/lib/prisma";
import { withOrganization } from "@/lib/tenant-context";
import { ProductionComingSoon } from "@/components/ProductionComingSoon";
import { ProductionWorkspace, type ProductionOrderItem } from "@/components/ProductionWorkspace";

export const instant = false;

async function ProductionContent() {
  const user = await getAuthenticatedUser();
  if (!user) {
    redirect("/login?next=/production");
  }

  const access = await getProductionAccessForUser(user);

  if (!access.launchedForUser) {
    return <ProductionComingSoon />;
  }

  if (!access.hasRolePermission) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="text-lg font-bold text-slate-900">Production Access Restricted</h1>
        <p className="mt-2 text-sm text-slate-600">
          Production is live, but your current role does not have permission to access this module.
          Contact your company administrator if you need Production access.
        </p>
      </div>
    );
  }

  const orders = await withOrganization(user.organizationId, () =>
    prisma.productionOrder.findMany({
      orderBy: [{ createdAt: "desc" }],
      include: {
        createdBy: { select: { id: true, name: true, email: true } },
      },
    }),
  );

  const initialOrders: ProductionOrderItem[] = orders.map((order) => ({
    id: order.id,
    batchCode: order.batchCode,
    productName: order.productName,
    quantity: order.quantity,
    unit: order.unit,
    status: order.status,
    assignedLine: order.assignedLine,
    dueDate: order.dueDate ? order.dueDate.toISOString() : null,
    notes: order.notes,
    createdAt: order.createdAt.toISOString(),
    createdBy: order.createdBy,
  }));

  return <ProductionWorkspace initialOrders={initialOrders} canWrite={access.canWrite} />;
}

export default function ProductionPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading Production…</div>}>
      <ProductionContent />
    </Suspense>
  );
}
