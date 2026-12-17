import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";

const createSubSchema = z.object({
  name: z.string().trim().min(1, "Subscription name is required.").max(120),
  amount: z.coerce.number().positive("Amount must be greater than zero."),
  billingCycle: z.enum(["WEEKLY", "MONTHLY", "YEARLY"]).default("MONTHLY"),
  nextBillingDate: z.string().min(1, "Next billing date is required."),
  categoryName: z.string().trim().max(80).default("Software"),
});

export async function GET() {
  const { errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;
  try {
    const subscriptions = await prisma.financeSubscription.findMany({
      orderBy: [{ nextBillingDate: "asc" }],
    });
    return NextResponse.json({ subscriptions }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;
  try {
    const body = createSubSchema.parse(await request.json());
    const subscription = await prisma.financeSubscription.create({
      data: {
        organizationId: user.organizationId,
        name: body.name,
        amount: body.amount,
        billingCycle: body.billingCycle,
        nextBillingDate: new Date(body.nextBillingDate),
        categoryName: body.categoryName,
        createdById: user.id,
      },
    });
    return NextResponse.json({ subscription }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
