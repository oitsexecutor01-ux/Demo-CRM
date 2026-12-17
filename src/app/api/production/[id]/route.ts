import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";
import { requireProductionAccess } from "@/lib/feature-launch";

const updateSchema = z.object({
  productName: z.string().trim().min(1).max(160).optional(),
  quantity: z.coerce.number().int().min(1).max(1_000_000).optional(),
  unit: z.string().trim().min(1).max(32).optional(),
  status: z.enum(["PLANNED", "IN_PROGRESS", "QUALITY_CHECK", "COMPLETED"]).optional(),
  assignedLine: z.string().trim().max(100).optional(),
  dueDate: z.string().datetime().nullable().optional(),
  notes: z.string().trim().max(1000).optional(),
});

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;
  try {
    const gate = await requireProductionAccess(user, { write: true });
    if (gate.errorResponse) return gate.errorResponse;

    const { id } = await context.params;
    const body = updateSchema.parse(await request.json());

    const existing = await prisma.productionOrder.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Production order not found." }, { status: 404 });
    }

    const order = await prisma.productionOrder.update({
      where: { id },
      data: {
        ...(body.productName !== undefined ? { productName: body.productName } : {}),
        ...(body.quantity !== undefined ? { quantity: body.quantity } : {}),
        ...(body.unit !== undefined ? { unit: body.unit } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
        ...(body.assignedLine !== undefined ? { assignedLine: body.assignedLine } : {}),
        ...(body.dueDate !== undefined ? { dueDate: body.dueDate ? new Date(body.dueDate) : null } : {}),
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
      },
      include: {
        createdBy: { select: { id: true, name: true, email: true } },
      },
    });
    return NextResponse.json({ order });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_request: Request, context: Context) {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;
  try {
    const gate = await requireProductionAccess(user, { write: true });
    if (gate.errorResponse) return gate.errorResponse;

    const { id } = await context.params;
    const result = await prisma.productionOrder.deleteMany({ where: { id } });
    if (!result.count) {
      return NextResponse.json({ error: "Production order not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error);
  }
}
