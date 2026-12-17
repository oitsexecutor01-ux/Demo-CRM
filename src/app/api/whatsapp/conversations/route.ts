import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { normalizePhone } from "@/lib/validators";
import {
  customerServiceWindowExpiresAt,
  isWithinCustomerServiceWindow,
  matchTenantRecordsByPhone,
} from "@/lib/whatsapp";

export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuth("integrations:read");
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const filter = (searchParams.get("filter") || "all").toLowerCase();
    const search = (searchParams.get("search") || "").trim();
    const limit = Math.min(Math.max(Number(searchParams.get("limit") || 40), 1), 100);
    const cursor = searchParams.get("cursor") || undefined;

    const where: Record<string, unknown> = {};
    if (filter === "unassigned") {
      where.ownerId = null;
    } else if (filter === "mine") {
      where.ownerId = user.id;
    }

    if (search) {
      where.OR = [
        { phone: { contains: search, mode: "insensitive" } },
        { senderName: { contains: search, mode: "insensitive" } },
        { lastMessagePreview: { contains: search, mode: "insensitive" } },
      ];
    }

    const conversations = await prisma.whatsAppConversation.findMany({
      where,
      orderBy: [{ lastMessageAt: "desc" }, { createdAt: "desc" }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: {
        owner: { select: { id: true, name: true, roleTitle: true } },
        connection: { select: { id: true, displayPhone: true, provider: true, connectionState: true } },
        readCursors: {
          where: { userId: user.id },
          select: { lastReadAt: true },
        },
        messages: {
          where: { direction: "INBOUND" },
          orderBy: { createdAt: "desc" },
          take: 25,
          select: { createdAt: true },
        },
      },
    });

    const hasMore = conversations.length > limit;
    const sliced = hasMore ? conversations.slice(0, limit) : conversations;
    const nextCursor = hasMore ? sliced[sliced.length - 1]?.id ?? null : null;

    const enriched = sliced
      .map((conv) => {
        const lastReadAt = conv.readCursors[0]?.lastReadAt ?? null;
        const unreadCount = conv.messages.filter(
          (m) => !lastReadAt || m.createdAt > lastReadAt,
        ).length;
        return {
          id: conv.id,
          connectionId: conv.connectionId,
          connection: conv.connection,
          providerSenderId: conv.providerSenderId,
          phone: conv.phone,
          senderName: conv.senderName,
          linkedRecordType: conv.linkedRecordType,
          linkedRecordId: conv.linkedRecordId,
          companyId: conv.companyId,
          contactId: conv.contactId,
          enquiryId: conv.enquiryId,
          clientId: conv.clientId,
          dataRecordId: conv.dataRecordId,
          ownerId: conv.ownerId,
          owner: conv.owner,
          lastCustomerMessageAt: conv.lastCustomerMessageAt,
          lastMessageAt: conv.lastMessageAt,
          lastMessagePreview: conv.lastMessagePreview,
          optedOut: conv.optedOut,
          windowOpen: isWithinCustomerServiceWindow(conv.lastCustomerMessageAt),
          windowExpiresAt: customerServiceWindowExpiresAt(conv.lastCustomerMessageAt),
          unreadCount,
        };
      })
      .filter((conv) => (filter === "unread" ? conv.unreadCount > 0 : true));

    return NextResponse.json({
      conversations: enriched,
      nextCursor,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

const startConversationSchema = z.object({
  phone: z.string().trim().min(6, "Valid phone number is required"),
  senderName: z.string().trim().optional(),
  simulateInboundText: z.string().trim().optional(),
});

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuth("integrations:write");
  if (errorResponse) return errorResponse;

  try {
    const raw = await request.json();
    const parsed = startConversationSchema.parse(raw);

    const connection = await prisma.whatsAppConnection.findFirst({
      where: { connectionState: "CONNECTED" },
      orderBy: { updatedAt: "desc" },
    });
    if (!connection) {
      return NextResponse.json(
        { error: "Connect a WhatsApp business number first in Connection Settings." },
        { status: 400 },
      );
    }

    const normalized = normalizePhone(parsed.phone) || parsed.phone.replace(/\D/g, "");
    const providerSenderId = normalized;
    const now = new Date();

    let conversation = await prisma.whatsAppConversation.findFirst({
      where: { connectionId: connection.id, providerSenderId },
    });

    if (!conversation) {
      const matched = await matchTenantRecordsByPhone(prisma, normalized);
      conversation = await prisma.whatsAppConversation.create({
        data: {
          connectionId: connection.id,
          providerSenderId,
          phone: normalized,
          senderName: parsed.senderName || null,
          linkedRecordType: matched.linkedRecordType,
          linkedRecordId: matched.linkedRecordId,
          companyId: matched.companyId,
          contactId: matched.contactId,
          enquiryId: matched.enquiryId,
          clientId: matched.clientId,
          dataRecordId: matched.dataRecordId,
          ownerId: matched.ownerId ?? user.id,
          optInSource: "STAFF_INITIATED",
          optInAt: now,
          optInScope: "CUSTOMER_SERVICE_AND_UPDATES",
        },
      });
    }

    if (parsed.simulateInboundText && connection.provider === "SANDBOX") {
      await prisma.$transaction(async (tx) => {
        await tx.whatsAppMessage.create({
          data: {
            connectionId: connection.id,
            conversationId: conversation!.id,
            externalMessageId: `sandbox_in_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            direction: "INBOUND",
            messageType: "TEXT",
            toPhone: normalized,
            body: parsed.simulateInboundText!,
            status: "DELIVERED",
            providerEventAt: now,
            companyId: conversation!.companyId,
            contactId: conversation!.contactId,
            enquiryId: conversation!.enquiryId,
          },
        });
        conversation = await tx.whatsAppConversation.update({
          where: { id: conversation!.id },
          data: {
            lastCustomerMessageAt: now,
            lastMessageAt: now,
            lastMessagePreview: parsed.simulateInboundText!.slice(0, 140),
          },
        });
      });
    }

    return NextResponse.json({ conversation }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
