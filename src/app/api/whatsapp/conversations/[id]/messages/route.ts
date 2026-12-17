import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { publishRealtime } from "@/lib/realtime/publish";
import {
  dispatchWhatsAppMessage,
  isWithinCustomerServiceWindow,
  resolveConnectionSecrets,
} from "@/lib/whatsapp";

const sendMessageSchema = z.object({
  body: z.string().trim().max(4096).default(""),
  messageType: z.enum(["TEXT", "TEMPLATE", "IMAGE", "DOCUMENT"]).default("TEXT"),
  clientRequestId: z.string().trim().min(1).max(128).optional(),
  templateName: z.string().trim().optional(),
  templateLanguage: z.string().trim().optional(),
  mediaUrl: z.string().trim().url().optional(),
  mediaMimeType: z.string().trim().optional(),
  mediaFilename: z.string().trim().optional(),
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
    const parsed = sendMessageSchema.parse(raw);

    if (parsed.messageType === "TEXT" && !parsed.body) {
      return NextResponse.json({ error: "Message text is required." }, { status: 400 });
    }
    if (parsed.messageType === "TEMPLATE" && !parsed.templateName) {
      return NextResponse.json({ error: "Template name is required." }, { status: 400 });
    }
    if ((parsed.messageType === "IMAGE" || parsed.messageType === "DOCUMENT") && !parsed.mediaUrl) {
      return NextResponse.json({ error: "Media URL is required for attachments." }, { status: 400 });
    }

    const conversation = await prisma.whatsAppConversation.findUnique({
      where: { id },
      include: { connection: true },
    });
    if (!conversation) {
      return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
    }
    if (conversation.connection.connectionState === "DISCONNECTED") {
      return NextResponse.json(
        { error: "WhatsApp business connection is disconnected." },
        { status: 409 },
      );
    }

    // Idempotency check: return existing message without creating a duplicate
    if (parsed.clientRequestId) {
      const existing = await prisma.whatsAppMessage.findFirst({
        where: { clientRequestId: parsed.clientRequestId },
        include: { sentBy: { select: { id: true, name: true } } },
      });
      if (existing) {
        return NextResponse.json({ message: existing, deduplicated: true }, { status: 200 });
      }
    }

    if (conversation.optedOut) {
      return NextResponse.json(
        { error: "Recipient has opted out of WhatsApp messages." },
        { status: 403 },
      );
    }

    const windowOpen = isWithinCustomerServiceWindow(conversation.lastCustomerMessageAt);
    if (!windowOpen && parsed.messageType !== "TEMPLATE") {
      return NextResponse.json(
        {
          error:
            "The 24-hour customer-service window has closed. Send an approved WhatsApp template instead.",
          code: "WINDOW_CLOSED",
        },
        { status: 422 },
      );
    }

    let messageBody = parsed.body;
    let templateLanguage = parsed.templateLanguage || "en";
    if (parsed.messageType === "TEMPLATE" && parsed.templateName) {
      const template = await prisma.whatsAppTemplate.findFirst({
        where: {
          name: parsed.templateName,
          ...(parsed.templateLanguage ? { language: parsed.templateLanguage } : {}),
        },
      });
      if (template) {
        if (template.approvalState !== "APPROVED") {
          return NextResponse.json(
            { error: `Template "${template.name}" is ${template.approvalState} and cannot be sent.` },
            { status: 422 },
          );
        }
        messageBody = messageBody || template.body;
        templateLanguage = template.language;
      }
    }

    // 1. Create durable outbox record in QUEUED state
    const outbox = await prisma.whatsAppMessage.create({
      data: {
        connectionId: conversation.connectionId,
        conversationId: conversation.id,
        clientRequestId: parsed.clientRequestId || null,
        direction: "OUTBOUND",
        messageType: parsed.messageType,
        toPhone: conversation.phone,
        templateName: parsed.templateName || null,
        templateLanguage: parsed.messageType === "TEMPLATE" ? templateLanguage : null,
        body: messageBody || `[${parsed.messageType}]`,
        mediaUrl: parsed.mediaUrl || null,
        mediaMimeType: parsed.mediaMimeType || null,
        mediaFilename: parsed.mediaFilename || null,
        status: "QUEUED",
        companyId: conversation.companyId,
        contactId: conversation.contactId,
        enquiryId: conversation.enquiryId,
        sentById: user.id,
      },
      include: { sentBy: { select: { id: true, name: true } } },
    });

    // 2. Dispatch to WhatsApp Cloud API / Sandbox using server-side credentials
    const secrets = resolveConnectionSecrets(conversation.connection);
    const dispatch = await dispatchWhatsAppMessage({
      provider: conversation.connection.provider,
      phoneNumberId: conversation.connection.phoneNumberId,
      accessToken: secrets.accessToken,
      apiUrl: secrets.apiUrl,
      toPhone: conversation.phone,
      messageType: parsed.messageType,
      body: messageBody,
      templateName: parsed.templateName,
      templateLanguage,
      mediaUrl: parsed.mediaUrl,
      mediaFilename: parsed.mediaFilename,
    });

    // 3. Update outbox record + conversation preview (NEVER update lastCustomerMessageAt!)
    const updated = await prisma.$transaction(async (tx) => {
      const msg = await tx.whatsAppMessage.update({
        where: { id: outbox.id },
        data: {
          externalMessageId: dispatch.externalMessageId,
          status: dispatch.status,
          errorMessage: dispatch.errorMessage,
          retryCount: dispatch.attempts - 1,
        },
        include: { sentBy: { select: { id: true, name: true } } },
      });

      await tx.whatsAppConversation.update({
        where: { id: conversation.id },
        data: {
          lastMessageAt: msg.createdAt,
          lastMessagePreview: msg.body.slice(0, 140),
        },
      });

      await tx.whatsAppAuditLog.create({
        data: {
          conversationId: conversation.id,
          userId: user.id,
          action: parsed.messageType === "TEMPLATE" ? "SEND_TEMPLATE" : "SEND_MESSAGE",
          details: {
            messageId: msg.id,
            status: dispatch.status,
            mode: dispatch.mode,
            templateName: parsed.templateName || null,
            templateLanguage: parsed.messageType === "TEMPLATE" ? templateLanguage : null,
          },
        },
      });

      await tx.integrationLog.create({
        data: {
          provider: "WHATSAPP",
          eventType: "OUTBOUND_MESSAGE",
          externalId: dispatch.externalMessageId,
          status: dispatch.mode,
          attempts: dispatch.attempts,
          message:
            dispatch.status === "SENT"
              ? `WhatsApp (${dispatch.mode}) sent to ${conversation.phone}`
              : `WhatsApp send failed: ${dispatch.errorMessage}`,
        },
      });

      if (conversation.companyId || conversation.contactId || conversation.enquiryId) {
        await tx.activity.create({
          data: {
            type: "WHATSAPP",
            summary: parsed.templateName
              ? `WhatsApp template "${parsed.templateName}" sent to ${conversation.phone}: ${msg.body}`
              : `WhatsApp reply sent to ${conversation.phone}: ${msg.body}`,
            outcome:
              dispatch.mode === "SANDBOX"
                ? "Sent (Sandbox Mode)"
                : dispatch.status === "SENT"
                  ? "Sent via WhatsApp Business API"
                  : `Failed: ${dispatch.errorMessage}`,
            staffId: user.id,
            companyId: conversation.companyId,
            contactId: conversation.contactId,
            enquiryId: conversation.enquiryId,
          },
        });
      }

      return msg;
    });

    const orgUsers = await prisma.user.findMany({
      where: { isActive: true },
      select: { id: true },
    });
    await publishRealtime(["whatsapp"], orgUsers.map((u) => u.id)).catch(() => {});

    return NextResponse.json(
      { message: updated, mode: dispatch.mode },
      { status: dispatch.status === "FAILED" ? 502 : 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
