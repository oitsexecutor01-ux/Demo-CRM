import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";

const createCategorySchema = z.object({
  name: z.string().trim().min(1, "Category name is required.").max(80),
  type: z.enum(["INCOME", "EXPENSE"]),
  color: z.string().trim().max(32).default("#6366f1"),
  budgetLimit: z.coerce.number().positive().nullable().optional(),
});

export async function GET() {
  const { errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;
  try {
    const categories = await prisma.financeCategory.findMany({
      orderBy: [{ type: "asc" }, { name: "asc" }],
      include: {
        _count: { select: { transactions: true } },
        transactions: { select: { amount: true } },
      },
    });
    return NextResponse.json(
      {
        categories: categories.map(({ transactions, ...cat }) => {
          const spentAmount = transactions.reduce((sum, t) => sum + t.amount, 0);
          const remainingAmount = cat.budgetLimit !== null ? cat.budgetLimit - spentAmount : null;
          return { ...cat, spentAmount, remainingAmount };
        }),
      },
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
    const body = createCategorySchema.parse(await request.json());
    const category = await prisma.financeCategory.create({
      data: {
        organizationId: user.organizationId,
        name: body.name,
        type: body.type,
        color: body.color,
        budgetLimit: body.budgetLimit ?? null,
        createdById: user.id,
      },
      include: { _count: { select: { transactions: true } } },
    });
    return NextResponse.json(
      {
        category: {
          ...category,
          spentAmount: 0,
          remainingAmount: category.budgetLimit ?? null,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
