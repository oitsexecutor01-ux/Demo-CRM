import { scheduleChatMessagePush } from "@/lib/chat-message-push";
import { CALL_PREFIX } from "@/lib/chat-call";
import { withRealtime } from "@/lib/realtime/publish";
import { chatFollowUpAccess } from "@/lib/follow-up-chat-server";
import { z } from "zod";
import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { ApiError, handleApiError } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";
import { withOrganization } from "@/lib/tenant-context";
import { requireChatAccess } from "@/lib/chat-server";

const channelSchema = z.string().min(1).max(300);
export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;
  try {
    return await withOrganization(user.organizationId, async () => {
      const params = new URL(request.url).searchParams;
      const channel = channelSchema.parse(params.get("channel"));
      await requireChatAccess(user, channel);
      const before = params.get("before");
      const after = params.get("after");
      if (before && after) throw new ApiError("Choose one message cursor.");
      const cursor = before || after;
      if (cursor && !await prisma.chatMessage.findFirst({ where: { id: cursor, channel, organizationId: user.organizationId }, select: { id: true } })) throw new ApiError("Message not found.", 404);
      const rows = await prisma.chatMessage.findMany({ where: { channel, organizationId: user.organizationId },
        orderBy: [{ createdAt: after ? "asc" : "desc" }, { id: after ? "asc" : "desc" }], take: 51,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      const callUpdates = after ? await prisma.chatMessage.findMany({ where: { channel, organizationId: user.organizationId, id: { startsWith: CALL_PREFIX }, createdAt: { gt: new Date(Date.now() - 24 * 3600000) } }, orderBy: { createdAt: "desc" }, take: 51 }) : [];
      return NextResponse.json({ messages: await chatFollowUpAccess(user, after ? rows.slice(0, 50) : rows.slice(0, 50).reverse()), callUpdates, hasMore: rows.length > 50 });
    });
  } catch (error) { return handleApiError(error); }
}

async function POSTHandler(request: Request) {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;
  try {
    return await withOrganization(user.organizationId, async () => {
      const input = z.object({ channel: channelSchema, body: z.string().trim().min(1).max(4000), id: z.uuid() }).strict().parse(await request.json());
      await requireChatAccess(user, input.channel);
      const existing = await prisma.chatMessage.findUnique({ where: { id: input.id, organizationId: user.organizationId } });
      if (existing && (existing.senderId !== user.id || existing.channel !== input.channel || existing.body !== input.body)) throw new ApiError("Message ID is already in use.", 409);
      const message = existing ?? await prisma.chatMessage.create({ data: { ...input, organizationId: user.organizationId, senderId: user.id, senderName: user.name } });
      if (!existing) scheduleChatMessagePush(user.organizationId, { id: message.id, channel: input.channel, senderId: user.id });
      return NextResponse.json({ message }, { status: existing ? 200 : 201 });
    });
  } catch (error) { return handleApiError(error); }
}

export const POST = withRealtime("chat", POSTHandler, { deferPublish: true });
