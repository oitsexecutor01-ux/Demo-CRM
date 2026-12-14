import { scheduleChatMessagePush } from "@/lib/chat-message-push";
import { z } from "zod";
import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { ApiError, handleApiError } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";
import { crmReadScopes } from "@/lib/org-access";
import { requireChatAccess } from "@/lib/chat-server";
import { dataChatShareBody } from "@/lib/data-chat-share";
import { withRealtime } from "@/lib/realtime/publish";

async function POSTHandler(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, errorResponse } = await requireAuth("leads:read");
  if (errorResponse) return errorResponse;
  try {
    const { id } = await params;
    const input = z.object({ channel: z.string().startsWith("department:").max(300), messageId: z.uuid() }).strict().parse(await request.json());
    await requireChatAccess(user, input.channel);
    const scope = await crmReadScopes(user);
    const record = await prisma.dataRecord.findFirst({
      where: { id, ownerId: scope.ownerIds, company: scope.sheetCompany }, include: { company: true },
    });
    if (!record) throw new ApiError("Data record not found.", 404);
    const existing = await prisma.chatMessage.findUnique({ where: { id: input.messageId } });
    if (existing) {
      if (existing.senderId !== user.id || existing.channel !== input.channel || existing.body.split("\n")[1] !== `Record: ${record.id}`) throw new ApiError("Message ID is already in use.", 409);
      return NextResponse.json({ message: existing });
    }
    const message = await prisma.chatMessage.create({ data: {
      id: input.messageId, channel: input.channel, senderId: user.id, senderName: user.name,
      body: dataChatShareBody(record),
    } });
    scheduleChatMessagePush(user.organizationId, { id: message.id, channel: input.channel, senderId: user.id });
    return NextResponse.json({ message }, { status: 201 });
  } catch (error) { return handleApiError(error); }
}

export const POST = withRealtime("chat", POSTHandler, { deferPublish: true });
