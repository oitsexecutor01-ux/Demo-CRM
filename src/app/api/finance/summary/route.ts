import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const { errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;

  try {
    const [transactions, categories, goals, subscriptions] = await Promise.all([
      prisma.financeTransaction.findMany({
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        include: { category: { select: { id: true, name: true, color: true, type: true } } },
      }),
      prisma.financeCategory.findMany({ orderBy: [{ type: "asc" }, { name: "asc" }] }),
      prisma.financeGoal.findMany({ orderBy: [{ status: "asc" }, { createdAt: "desc" }] }),
      prisma.financeSubscription.findMany({ orderBy: [{ nextBillingDate: "asc" }] }),
    ]);

    const totalIncome = transactions
      .filter((t) => t.type === "INCOME")
      .reduce((sum, t) => sum + t.amount, 0);
    const totalExpense = transactions
      .filter((t) => t.type === "EXPENSE")
      .reduce((sum, t) => sum + t.amount, 0);
    const netBalance = totalIncome - totalExpense;

    const monthlySubscriptionCost = subscriptions
      .filter((s) => s.isActive)
      .reduce((sum, s) => {
        if (s.billingCycle === "YEARLY") return sum + s.amount / 12;
        if (s.billingCycle === "WEEKLY") return sum + s.amount * 4.33;
        return sum + s.amount;
      }, 0);

    const categoryBreakdown = categories.map((cat) => {
      const spent = transactions
        .filter((t) => t.categoryId === cat.id)
        .reduce((sum, t) => sum + t.amount, 0);
      return {
        id: cat.id,
        name: cat.name,
        type: cat.type,
        color: cat.color,
        budgetLimit: cat.budgetLimit,
        total: spent,
      };
    });

    return NextResponse.json(
      {
        summary: {
          totalIncome,
          totalExpense,
          netBalance,
          transactionCount: transactions.length,
          activeGoalsCount: goals.filter((g) => g.status === "ACTIVE").length,
          activeSubscriptionsCount: subscriptions.filter((s) => s.isActive).length,
          monthlySubscriptionCost,
        },
        recentTransactions: transactions.slice(0, 8),
        categoryBreakdown,
        goals,
        subscriptions,
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
