import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { publishRealtime } from "@/lib/realtime/publish";

const assignSchema = z.object({
  ownerId: z.string().trim().min(1).nullable(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { user, errorResponse } = await requireAuth("integrations:write");
  if (errorResponse) return errorResponse;

  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = assignSchema.parse(body);

    const existing = await prisma.whatsAppConversation.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
    }

    if (parsed.ownerId) {
      const targetUser = await prisma.user.findUnique({
        where: { id: parsed.ownerId },
        select: { id: true, isActive: true },
      });
      if (!targetUser || !targetUser.isActive) {
        return NextResponse.json({ error: "Selected staff member is not available." }, { status: 400 });
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const conv = await tx.whatsAppConversation.update({
        where: { id },
        data: { ownerId: parsed.ownerId },
        include: { owner: { select: { id: true, name: true, roleTitle: true } } },
      });
      await tx.whatsAppAuditLog.create({
        data: {
          conversationId: id,
          userId: user.id,
          action: "ASSIGN",
          details: { previousOwnerId: existing.ownerId, newOwnerId: parsed.ownerId },
        },
      });
      return conv;
    });

    const orgUsers = await prisma.user.findMany({
      where: { isActive: true },
      select: { id: true },
    });
    await publishRealtime(["whatsapp"], orgUsers.map((u) => u.id)).catch(() => {});

    return NextResponse.json({ conversation: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
