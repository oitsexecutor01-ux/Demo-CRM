import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const optSchema = z.object({
  optedOut: z.boolean(),
  optInSource: z.string().trim().optional(),
  optInScope: z.string().trim().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { user, errorResponse } = await requireAuth("integrations:write");
  if (errorResponse) return errorResponse;

  try {
    const { id } = await context.params;
    const raw = await request.json();
    const parsed = optSchema.parse(raw);

    const existing = await prisma.whatsAppConversation.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
    }

    const now = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      const conv = await tx.whatsAppConversation.update({
        where: { id },
        data: {
          optedOut: parsed.optedOut,
          optedOutAt: parsed.optedOut ? now : null,
          ...(parsed.optedOut
            ? {}
            : {
                optInSource: parsed.optInSource || "STAFF_RECORDED",
                optInScope: parsed.optInScope || "CUSTOMER_SERVICE_AND_UPDATES",
                optInAt: now,
              }),
        },
      });
      await tx.whatsAppAuditLog.create({
        data: {
          conversationId: id,
          userId: user.id,
          action: parsed.optedOut ? "OPT_OUT" : "OPT_IN",
          details: {
            source: parsed.optInSource || "STAFF_UPDATE",
            scope: parsed.optInScope || null,
          },
        },
      });
      return conv;
    });

    return NextResponse.json({ conversation: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
