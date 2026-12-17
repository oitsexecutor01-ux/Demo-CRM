import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";
import { requireProductionAccess } from "@/lib/feature-launch";

const createSchema = z.object({
  batchCode: z.string().trim().min(1, "Batch code is required.").max(64),
  productName: z.string().trim().min(1, "Product name is required.").max(160),
  quantity: z.coerce.number().int().min(1).max(1_000_000),
  unit: z.string().trim().min(1).max(32).default("units"),
  status: z.enum(["PLANNED", "IN_PROGRESS", "QUALITY_CHECK", "COMPLETED"]).default("PLANNED"),
  assignedLine: z.string().trim().max(100).default(""),
  dueDate: z.string().datetime().optional().nullable(),
  notes: z.string().trim().max(1000).default(""),
});

export async function GET() {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;
  try {
    const gate = await requireProductionAccess(user);
    if (gate.errorResponse) return gate.errorResponse;

    const orders = await prisma.productionOrder.findMany({
      orderBy: [{ createdAt: "desc" }],
      include: {
        createdBy: { select: { id: true, name: true, email: true } },
      },
    });
    return NextResponse.json(
      { orders, canWrite: gate.access.canWrite },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;
  try {
    const gate = await requireProductionAccess(user, { write: true });
    if (gate.errorResponse) return gate.errorResponse;

    const body = createSchema.parse(await request.json());
    const order = await prisma.productionOrder.create({
      data: {
        organizationId: user.organizationId,
        batchCode: body.batchCode,
        productName: body.productName,
        quantity: body.quantity,
        unit: body.unit,
        status: body.status,
        assignedLine: body.assignedLine,
        dueDate: body.dueDate ? new Date(body.dueDate) : null,
        notes: body.notes,
        createdById: user.id,
      },
      include: {
        createdBy: { select: { id: true, name: true, email: true } },
      },
    });
    return NextResponse.json({ order }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
