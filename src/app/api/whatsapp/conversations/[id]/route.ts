import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { customerServiceWindowExpiresAt, isWithinCustomerServiceWindow } from "@/lib/whatsapp";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { user, errorResponse } = await requireAuth("integrations:read");
  if (errorResponse) return errorResponse;

  try {
    const { id } = await context.params;
    const conversation = await prisma.whatsAppConversation.findUnique({
      where: { id },
      include: {
        owner: { select: { id: true, name: true, roleTitle: true } },
        connection: {
          select: {
            id: true,
            provider: true,
            displayPhone: true,
            connectionState: true,
            healthStatus: true,
          },
        },
        messages: {
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          include: {
            sentBy: { select: { id: true, name: true } },
          },
        },
        readCursors: {
          where: { userId: user.id },
          select: { lastReadAt: true },
        },
      },
    });

    if (!conversation) {
      return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
    }

    const [company, contact, enquiry, client, dataRecord, staffList] = await Promise.all([
      conversation.companyId
        ? prisma.company.findUnique({
            where: { id: conversation.companyId },
            select: { id: true, name: true, city: true },
          })
        : null,
      conversation.contactId
        ? prisma.contact.findUnique({
            where: { id: conversation.contactId },
            select: { id: true, name: true, phone: true, whatsappNumber: true, email: true },
          })
        : null,
      conversation.enquiryId
        ? prisma.enquiry.findUnique({
            where: { id: conversation.enquiryId },
            select: { id: true, title: true, stage: true, ownerId: true },
          })
        : null,
      conversation.clientId
        ? prisma.client.findUnique({
            where: { id: conversation.clientId },
            select: { id: true, clientCode: true },
          })
        : null,
      conversation.dataRecordId
        ? prisma.dataRecord.findUnique({
            where: { id: conversation.dataRecordId },
            select: { id: true, companyId: true, payload: true },
          }).then((d) => {
            if (!d) return null;
            const p = d.payload && typeof d.payload === "object" ? (d.payload as Record<string, unknown>) : null;
            const contact = p?.contact && typeof p.contact === "object" ? (p.contact as Record<string, unknown>) : null;
            return {
              id: d.id,
              companyName: typeof p?.companyName === "string" ? p.companyName : null,
              contactPerson: typeof contact?.name === "string" ? contact.name : null,
              phone: typeof contact?.phone === "string" ? contact.phone : null,
            };
          })
        : null,
      prisma.user.findMany({
        where: { isActive: true },
        orderBy: { name: "asc" },
        select: { id: true, name: true, roleTitle: true },
      }),
    ]);

    return NextResponse.json({
      conversation: {
        id: conversation.id,
        connectionId: conversation.connectionId,
        connection: conversation.connection,
        providerSenderId: conversation.providerSenderId,
        phone: conversation.phone,
        senderName: conversation.senderName,
        linkedRecordType: conversation.linkedRecordType,
        linkedRecordId: conversation.linkedRecordId,
        ownerId: conversation.ownerId,
        owner: conversation.owner,
        lastCustomerMessageAt: conversation.lastCustomerMessageAt,
        lastMessageAt: conversation.lastMessageAt,
        optedOut: conversation.optedOut,
        optedOutAt: conversation.optedOutAt,
        optInSource: conversation.optInSource,
        optInAt: conversation.optInAt,
        optInScope: conversation.optInScope,
        windowOpen: isWithinCustomerServiceWindow(conversation.lastCustomerMessageAt),
        windowExpiresAt: customerServiceWindowExpiresAt(conversation.lastCustomerMessageAt),
        lastReadAt: conversation.readCursors[0]?.lastReadAt ?? null,
      },
      messages: conversation.messages,
      linkedRecords: { company, contact, enquiry, client, dataRecord },
      staffList,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
