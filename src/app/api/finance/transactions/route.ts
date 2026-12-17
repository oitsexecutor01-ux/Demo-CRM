import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";

const createTxSchema = z.object({
  type: z.enum(["INCOME", "EXPENSE"]),
  amount: z.coerce.number().positive("Amount must be greater than zero."),
  description: z.string().trim().min(1, "Description is required.").max(200),
  categoryId: z.string().trim().optional().nullable(),
  date: z.string().optional(),
  paymentMethod: z.string().trim().max(60).default("Bank Transfer"),
  notes: z.string().trim().max(500).default(""),
});

export async function GET(request: Request) {
  const { errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;
  try {
    const params = new URL(request.url).searchParams;
    const type = params.get("type");
    const transactions = await prisma.financeTransaction.findMany({
      where: type === "INCOME" || type === "EXPENSE" ? { type } : undefined,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      include: {
        category: { select: { id: true, name: true, color: true, type: true } },
        createdBy: { select: { id: true, name: true } },
      },
    });
    return NextResponse.json({ transactions }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;
  try {
    const body = createTxSchema.parse(await request.json());
    const transaction = await prisma.financeTransaction.create({
      data: {
        organizationId: user.organizationId,
        type: body.type,
        amount: body.amount,
        description: body.description,
        categoryId: body.categoryId || null,
        date: body.date ? new Date(body.date) : new Date(),
        paymentMethod: body.paymentMethod,
        notes: body.notes,
        createdById: user.id,
      },
      include: {
        category: { select: { id: true, name: true, color: true, type: true } },
        createdBy: { select: { id: true, name: true } },
      },
    });
    return NextResponse.json({ transaction }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
