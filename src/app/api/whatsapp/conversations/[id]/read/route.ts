import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { user, errorResponse } = await requireAuth("integrations:read");
  if (errorResponse) return errorResponse;

  try {
    const { id } = await context.params;
    const conversation = await prisma.whatsAppConversation.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!conversation) {
      return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
    }

    const now = new Date();
    const cursor = await prisma.whatsAppReadCursor.upsert({
      where: { conversationId_userId: { conversationId: id, userId: user.id } },
      update: { lastReadAt: now },
      create: { conversationId: id, userId: user.id, lastReadAt: now },
    });

    return NextResponse.json({ cursor });
  } catch (error) {
    return handleApiError(error);
  }
}
