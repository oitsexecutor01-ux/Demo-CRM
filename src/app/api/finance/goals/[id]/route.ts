import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";

const patchGoalSchema = z.object({
  addAmount: z.coerce.number().positive().optional(),
  currentAmount: z.coerce.number().min(0).optional(),
  status: z.enum(["ACTIVE", "COMPLETED"]).optional(),
});

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  const { errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;
  try {
    const { id } = await context.params;
    const body = patchGoalSchema.parse(await request.json());
    const existing = await prisma.financeGoal.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Goal not found." }, { status: 404 });
    }
    const nextAmount =
      body.addAmount !== undefined
        ? existing.currentAmount + body.addAmount
        : body.currentAmount ?? existing.currentAmount;
    const nextStatus =
      body.status ?? (nextAmount >= existing.targetAmount ? "COMPLETED" : "ACTIVE");

    const goal = await prisma.financeGoal.update({
      where: { id },
      data: { currentAmount: nextAmount, status: nextStatus },
    });
    return NextResponse.json({ goal });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_request: Request, context: Context) {
  const { errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;
  try {
    const { id } = await context.params;
    const result = await prisma.financeGoal.deleteMany({ where: { id } });
    if (!result.count) {
      return NextResponse.json({ error: "Goal not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error);
  }
}
