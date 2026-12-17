import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";

const patchSubSchema = z.object({
  isActive: z.boolean(),
});

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  const { errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;
  try {
    const { id } = await context.params;
    const body = patchSubSchema.parse(await request.json());
    const result = await prisma.financeSubscription.updateMany({
      where: { id },
      data: { isActive: body.isActive },
    });
    if (!result.count) {
      return NextResponse.json({ error: "Subscription not found." }, { status: 404 });
    }
    const subscription = await prisma.financeSubscription.findUnique({ where: { id } });
    return NextResponse.json({ subscription });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_request: Request, context: Context) {
  const { errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;
  try {
    const { id } = await context.params;
    const result = await prisma.financeSubscription.deleteMany({ where: { id } });
    if (!result.count) {
      return NextResponse.json({ error: "Subscription not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error);
  }
}
