import type { MessageDeliveryStatus, PrismaClient } from "@prisma/client";
import { fetchWithRetry } from "./integrations";
import { prisma, systemPrisma } from "./prisma";
import { publishRealtime } from "./realtime/publish";
import { withOrganization } from "./tenant-context";
import { normalizePhone } from "./validators";

export const CUSTOMER_SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;

export function isWithinCustomerServiceWindow(
  lastCustomerMessageAt: Date | string | null | undefined,
  now = new Date(),
): boolean {
  if (!lastCustomerMessageAt) return false;
  const ts = typeof lastCustomerMessageAt === "string"
    ? new Date(lastCustomerMessageAt).getTime()
    : lastCustomerMessageAt.getTime();
  if (!Number.isFinite(ts)) return false;
  return now.getTime() - ts <= CUSTOMER_SERVICE_WINDOW_MS;
}

export function customerServiceWindowExpiresAt(
  lastCustomerMessageAt: Date | string | null | undefined,
): Date | null {
  if (!lastCustomerMessageAt) return null;
  const ts = typeof lastCustomerMessageAt === "string"
    ? new Date(lastCustomerMessageAt).getTime()
    : lastCustomerMessageAt.getTime();
  if (!Number.isFinite(ts)) return null;
  return new Date(ts + CUSTOMER_SERVICE_WINDOW_MS);
}

const STATUS_RANK: Record<MessageDeliveryStatus, number> = {
  QUEUED: 1,
  SENT: 2,
  FAILED: 2,
  DELIVERED: 3,
  READ: 4,
};

/**
 * Prevent late or out-of-order status webhooks from downgrading a message
 * (for example, a delayed SENT callback after DELIVERED or READ).
 */
export function shouldApplyStatusUpdate(
  currentStatus: MessageDeliveryStatus,
  nextStatus: MessageDeliveryStatus,
  currentEventAt: Date | null | undefined,
  nextEventAt: Date | null | undefined,
): boolean {
  if (currentEventAt && nextEventAt && nextEventAt.getTime() < currentEventAt.getTime()) {
    return false;
  }
  if (currentStatus === nextStatus) return true;
  if (nextStatus === "FAILED" && (currentStatus === "DELIVERED" || currentStatus === "READ")) {
    return false;
  }
  return STATUS_RANK[nextStatus] >= STATUS_RANK[currentStatus];
}

export function isOptOutKeyword(text: string): boolean {
  const normalized = text.trim().toUpperCase();
  return ["STOP", "UNSUBSCRIBE", "CANCEL", "END", "QUIT", "OPT OUT", "OPTOUT"].includes(normalized);
}

export function isOptInKeyword(text: string): boolean {
  const normalized = text.trim().toUpperCase();
  return ["START", "SUBSCRIBE", "UNSTOP"].includes(normalized);
}

export function parseProviderTimestamp(raw: unknown): Date {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return new Date(raw > 1e12 ? raw : raw * 1000);
  }
  if (typeof raw === "string" && /^\d+$/.test(raw.trim())) {
    const num = Number(raw.trim());
    return new Date(num > 1e12 ? num : num * 1000);
  }
  return new Date();
}

export async function matchTenantRecordsByPhone(
  db: Pick<PrismaClient, "contact" | "enquiry" | "dataRecord">,
  phone: string,
) {
  const norm = normalizePhone(phone);
  if (!norm) {
    return {
      linkedRecordType: null as string | null,
      linkedRecordId: null as string | null,
      companyId: null as string | null,
      contactId: null as string | null,
      enquiryId: null as string | null,
      clientId: null as string | null,
      dataRecordId: null as string | null,
      ownerId: null as string | null,
    };
  }

  const contacts = await db.contact.findMany({
    include: {
      company: {
        include: {
          client: { select: { id: true } },
        },
      },
      enquiries: {
        orderBy: { updatedAt: "desc" },
        take: 1,
        select: { id: true, ownerId: true },
      },
    },
  });

  const matchedContact = contacts.find((c) => {
    return normalizePhone(c.phone) === norm || normalizePhone(c.whatsappNumber) === norm;
  });

  if (matchedContact) {
    const latestEnquiry = matchedContact.enquiries[0] ?? null;
    const client = matchedContact.company?.client ?? null;
    if (client) {
      return {
        linkedRecordType: "CLIENT",
        linkedRecordId: client.id,
        companyId: matchedContact.companyId,
        contactId: matchedContact.id,
        enquiryId: latestEnquiry?.id ?? null,
        clientId: client.id,
        dataRecordId: null,
        ownerId: matchedContact.company?.assignedStaffId ?? latestEnquiry?.ownerId ?? null,
      };
    }
    if (latestEnquiry) {
      return {
        linkedRecordType: "ENQUIRY",
        linkedRecordId: latestEnquiry.id,
        companyId: matchedContact.companyId,
        contactId: matchedContact.id,
        enquiryId: latestEnquiry.id,
        clientId: null,
        dataRecordId: null,
        ownerId: latestEnquiry.ownerId ?? matchedContact.company?.assignedStaffId ?? null,
      };
    }
    return {
      linkedRecordType: "CONTACT",
      linkedRecordId: matchedContact.id,
      companyId: matchedContact.companyId,
      contactId: matchedContact.id,
      enquiryId: null,
      clientId: null,
      dataRecordId: null,
      ownerId: matchedContact.company?.assignedStaffId ?? null,
    };
  }

  const dataRecords = await db.dataRecord.findMany({
    select: { id: true, companyId: true, ownerId: true, payload: true },
    orderBy: { updatedAt: "desc" },
  });
  const matchedData = dataRecords.find((d) => {
    const p = d.payload && typeof d.payload === "object" ? (d.payload as Record<string, unknown>) : null;
    const contact = p?.contact && typeof p.contact === "object" ? (p.contact as Record<string, unknown>) : null;
    const rawPhone =
      (typeof p?.phone === "string" ? p.phone : null) ||
      (typeof contact?.phone === "string" ? contact.phone : null) ||
      (typeof contact?.whatsappNumber === "string" ? contact.whatsappNumber : null);
    return normalizePhone(rawPhone) === norm;
  });
  if (matchedData) {
    return {
      linkedRecordType: "DATA_RECORD",
      linkedRecordId: matchedData.id,
      companyId: matchedData.companyId,
      contactId: null,
      enquiryId: null,
      clientId: null,
      dataRecordId: matchedData.id,
      ownerId: matchedData.ownerId ?? null,
    };
  }

  return {
    linkedRecordType: null,
    linkedRecordId: null,
    companyId: null,
    contactId: null,
    enquiryId: null,
    clientId: null,
    dataRecordId: null,
    ownerId: null,
  };
}

export function resolveConnectionSecrets(connection?: {
  secretRef?: string | null;
  verifyTokenRef?: string | null;
} | null) {
  const secretKey = connection?.secretRef || "WHATSAPP_ACCESS_TOKEN";
  const verifyKey = connection?.verifyTokenRef || "WHATSAPP_WEBHOOK_VERIFY_TOKEN";
  return {
    accessToken: process.env[secretKey] || process.env.WHATSAPP_ACCESS_TOKEN || "",
    verifyToken: process.env[verifyKey] || process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || "",
    appSecret: process.env.WHATSAPP_APP_SECRET || "",
    apiUrl: process.env.WHATSAPP_API_URL || "https://graph.facebook.com/v20.0",
  };
}

export async function dispatchWhatsAppMessage(input: {
  provider: string;
  phoneNumberId: string;
  accessToken: string;
  apiUrl: string;
  toPhone: string;
  messageType: "TEXT" | "TEMPLATE" | "IMAGE" | "DOCUMENT";
  body: string;
  templateName?: string | null;
  templateLanguage?: string | null;
  mediaUrl?: string | null;
  mediaFilename?: string | null;
}): Promise<{
  externalMessageId: string;
  status: "SENT" | "FAILED";
  mode: "LIVE" | "SANDBOX" | "FAILED";
  errorMessage: string | null;
  attempts: number;
}> {
  const toDigits = normalizePhone(input.toPhone) || input.toPhone.replace(/\D/g, "");
  const fallbackId = `sandbox_wa_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  if (!input.accessToken || !input.phoneNumberId || input.provider === "SANDBOX") {
    return {
      externalMessageId: fallbackId,
      status: "SENT",
      mode: "SANDBOX",
      errorMessage: null,
      attempts: 1,
    };
  }

  let payload: Record<string, unknown>;
  if (input.messageType === "TEMPLATE" && input.templateName) {
    payload = {
      messaging_product: "whatsapp",
      to: toDigits,
      type: "template",
      template: {
        name: input.templateName,
        language: { code: input.templateLanguage || "en" },
      },
    };
  } else if (input.messageType === "IMAGE" && input.mediaUrl) {
    payload = {
      messaging_product: "whatsapp",
      to: toDigits,
      type: "image",
      image: {
        link: input.mediaUrl,
        ...(input.body ? { caption: input.body } : {}),
      },
    };
  } else if (input.messageType === "DOCUMENT" && input.mediaUrl) {
    payload = {
      messaging_product: "whatsapp",
      to: toDigits,
      type: "document",
      document: {
        link: input.mediaUrl,
        ...(input.mediaFilename ? { filename: input.mediaFilename } : {}),
        ...(input.body ? { caption: input.body } : {}),
      },
    };
  } else {
    payload = {
      messaging_product: "whatsapp",
      to: toDigits,
      type: "text",
      text: { body: input.body },
    };
  }

  try {
    const result = await fetchWithRetry(
      `${input.apiUrl}/${input.phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${input.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      },
      3,
    );
    const json = await result.response.json().catch(() => ({}));
    if (result.response.ok && json.messages?.[0]?.id) {
      return {
        externalMessageId: String(json.messages[0].id),
        status: "SENT",
        mode: "LIVE",
        errorMessage: null,
        attempts: result.attempts,
      };
    }
    return {
      externalMessageId: fallbackId,
      status: "FAILED",
      mode: "FAILED",
      errorMessage: json.error?.message || `HTTP ${result.response.status}`,
      attempts: result.attempts,
    };
  } catch (err) {
    return {
      externalMessageId: fallbackId,
      status: "FAILED",
      mode: "FAILED",
      errorMessage: err instanceof Error ? err.message : "Network error",
      attempts: 3,
    };
  }
}

function extractInboundContent(msg: Record<string, unknown>): {
  messageType: "TEXT" | "IMAGE" | "DOCUMENT";
  body: string;
  mediaUrl: string | null;
  mediaMimeType: string | null;
  mediaFilename: string | null;
} {
  const type = String(msg.type || "text").toLowerCase();
  if (type === "image" && msg.image && typeof msg.image === "object") {
    const img = msg.image as Record<string, unknown>;
    return {
      messageType: "IMAGE",
      body: String(img.caption || "[Image attachment]"),
      mediaUrl: typeof img.url === "string" ? img.url : typeof img.id === "string" ? `whatsapp-media://${img.id}` : null,
      mediaMimeType: typeof img.mime_type === "string" ? img.mime_type : "image/jpeg",
      mediaFilename: null,
    };
  }
  if (type === "document" && msg.document && typeof msg.document === "object") {
    const doc = msg.document as Record<string, unknown>;
    return {
      messageType: "DOCUMENT",
      body: String(doc.caption || doc.filename || "[Document attachment]"),
      mediaUrl: typeof doc.url === "string" ? doc.url : typeof doc.id === "string" ? `whatsapp-media://${doc.id}` : null,
      mediaMimeType: typeof doc.mime_type === "string" ? doc.mime_type : "application/pdf",
      mediaFilename: typeof doc.filename === "string" ? doc.filename : "document.pdf",
    };
  }
  if (type === "button" && msg.button && typeof msg.button === "object") {
    const btn = msg.button as Record<string, unknown>;
    return {
      messageType: "TEXT",
      body: String(btn.text || "[Button reply]"),
      mediaUrl: null,
      mediaMimeType: null,
      mediaFilename: null,
    };
  }
  const textObj = msg.text && typeof msg.text === "object" ? (msg.text as Record<string, unknown>) : null;
  return {
    messageType: "TEXT",
    body: String(textObj?.body || "[Non-text WhatsApp message]"),
    mediaUrl: null,
    mediaMimeType: null,
    mediaFilename: null,
  };
}

export async function processWhatsAppWebhookPayload(payload: Record<string, unknown>) {
  const entries = Array.isArray(payload.entry) ? payload.entry : [];
  let processedMessages = 0;
  let processedStatuses = 0;
  let duplicatesIgnored = 0;

  for (const entry of entries) {
    const entryObj = entry && typeof entry === "object" ? (entry as Record<string, unknown>) : {};
    const accountId = typeof entryObj.id === "string" ? entryObj.id : "default-waba";
    const changes = Array.isArray(entryObj.changes) ? entryObj.changes : [];

    for (const change of changes) {
      const changeObj = change && typeof change === "object" ? (change as Record<string, unknown>) : {};
      const value = changeObj.value && typeof changeObj.value === "object"
        ? (changeObj.value as Record<string, unknown>)
        : {};
      const metadata = value.metadata && typeof value.metadata === "object"
        ? (value.metadata as Record<string, unknown>)
        : {};
      const phoneNumberId = typeof metadata.phone_number_id === "string"
        ? metadata.phone_number_id
        : process.env.WHATSAPP_PHONE_NUMBER_ID || "sandbox-phone";
      const displayPhone = typeof metadata.display_phone_number === "string"
        ? metadata.display_phone_number
        : "";

      // Resolve business connection across tenants using systemPrisma
      let connection = await systemPrisma.whatsAppConnection.findFirst({
        where: { phoneNumberId },
      });

      if (!connection && accountId !== "default-waba") {
        connection = await systemPrisma.whatsAppConnection.findFirst({
          where: { accountId },
        });
      }

      // Single-tenant fallback for legacy/env-only sandbox tests
      if (!connection) {
        const envOrg = "legacy-sivan-films";
        const orgExists = await systemPrisma.organization.findUnique({
          where: { id: envOrg },
          select: { id: true },
        });
        if (!orgExists) continue;
        connection = await systemPrisma.whatsAppConnection.create({
          data: {
            organizationId: envOrg,
            provider: process.env.WHATSAPP_ACCESS_TOKEN ? "META_CLOUD" : "SANDBOX",
            accountId,
            phoneNumberId,
            displayPhone,
            connectionState: "CONNECTED",
            healthStatus: "HEALTHY",
          },
        });
      }

      if (connection.connectionState === "DISCONNECTED") {
        continue;
      }

      await withOrganization(connection.organizationId, async () => {
        await prisma.whatsAppConnection.update({
          where: { id: connection.id },
          data: { lastWebhookAt: new Date(), healthStatus: "HEALTHY", lastError: null },
        });

        // 1. Process delivery status updates
        const statuses = Array.isArray(value.statuses) ? value.statuses : [];
        for (const rawStatus of statuses) {
          const st = rawStatus && typeof rawStatus === "object" ? (rawStatus as Record<string, unknown>) : {};
          const extId = typeof st.id === "string" ? st.id : "";
          const statusStr = String(st.status || "").toUpperCase();
          if (!extId || !["SENT", "DELIVERED", "READ", "FAILED"].includes(statusStr)) continue;

          const nextStatus = statusStr as MessageDeliveryStatus;
          const eventAt = parseProviderTimestamp(st.timestamp);
          const errors = Array.isArray(st.errors) ? st.errors : [];
          const firstError = errors[0] && typeof errors[0] === "object" ? (errors[0] as Record<string, unknown>) : null;
          const errTitle = typeof firstError?.title === "string"
            ? firstError.title
            : typeof firstError?.message === "string"
              ? firstError.message
              : null;

          const existing = await prisma.whatsAppMessage.findFirst({
            where: {
              externalMessageId: extId,
              OR: [{ connectionId: connection.id }, { connectionId: null }],
            },
          });

          if (existing && shouldApplyStatusUpdate(existing.status, nextStatus, existing.providerEventAt, eventAt)) {
            await prisma.whatsAppMessage.update({
              where: { id: existing.id },
              data: {
                status: nextStatus,
                providerEventAt: eventAt,
                errorMessage: nextStatus === "FAILED" ? (errTitle || existing.errorMessage) : null,
              },
            });
            processedStatuses++;
          }

          await prisma.integrationLog.create({
            data: {
              provider: "WHATSAPP",
              eventType: "DELIVERY_STATUS",
              externalId: extId,
              status: "SUCCESS",
              message: `Message ${extId} status event: ${statusStr}`,
            },
          });
        }

        // 2. Process inbound messages
        const messages = Array.isArray(value.messages) ? value.messages : [];
        const contactsMeta = Array.isArray(value.contacts) ? value.contacts : [];
        const firstContact = contactsMeta[0] && typeof contactsMeta[0] === "object"
          ? (contactsMeta[0] as Record<string, unknown>)
          : null;
        const profile = firstContact?.profile && typeof firstContact.profile === "object"
          ? (firstContact.profile as Record<string, unknown>)
          : null;
        const senderName = typeof profile?.name === "string" ? profile.name : null;

        for (const rawMsg of messages) {
          const msg = rawMsg && typeof rawMsg === "object" ? (rawMsg as Record<string, unknown>) : {};
          const extId = typeof msg.id === "string" ? msg.id : "";
          if (!extId) continue;

          const duplicate = await prisma.whatsAppMessage.findFirst({
            where: { connectionId: connection.id, externalMessageId: extId },
            select: { id: true },
          });
          if (duplicate) {
            duplicatesIgnored++;
            await prisma.integrationLog.create({
              data: {
                provider: "WHATSAPP",
                eventType: "INBOUND_DUPLICATE",
                externalId: extId,
                status: "DUPLICATE_IGNORED",
                message: `Ignored duplicate WhatsApp webhook ${extId}`,
              },
            });
            continue;
          }

          const providerSenderId = String(msg.from || "");
          if (!providerSenderId) continue;
          const normalizedPhone = normalizePhone(providerSenderId) || providerSenderId;
          const eventAt = parseProviderTimestamp(msg.timestamp);
          const content = extractInboundContent(msg);
          const optedOut = isOptOutKeyword(content.body);
          const optedIn = isOptInKeyword(content.body);

          let conversation = await prisma.whatsAppConversation.findFirst({
            where: {
              connectionId: connection.id,
              providerSenderId,
            },
          });

          if (!conversation) {
            const matched = await matchTenantRecordsByPhone(prisma, normalizedPhone);
            conversation = await prisma.whatsAppConversation.create({
              data: {
                connectionId: connection.id,
                providerSenderId,
                phone: normalizedPhone,
                senderName,
                linkedRecordType: matched.linkedRecordType,
                linkedRecordId: matched.linkedRecordId,
                companyId: matched.companyId,
                contactId: matched.contactId,
                enquiryId: matched.enquiryId,
                clientId: matched.clientId,
                dataRecordId: matched.dataRecordId,
                ownerId: matched.ownerId,
                lastCustomerMessageAt: eventAt,
                lastMessageAt: eventAt,
                lastMessagePreview: content.body.slice(0, 140),
                optedOut,
                optedOutAt: optedOut ? eventAt : null,
                optInSource: optedIn ? "WHATSAPP_INBOUND" : null,
                optInAt: optedIn ? eventAt : null,
              },
            });
          } else {
            conversation = await prisma.whatsAppConversation.update({
              where: { id: conversation.id },
              data: {
                senderName: senderName || conversation.senderName,
                lastCustomerMessageAt:
                  !conversation.lastCustomerMessageAt || eventAt > conversation.lastCustomerMessageAt
                    ? eventAt
                    : conversation.lastCustomerMessageAt,
                lastMessageAt:
                  !conversation.lastMessageAt || eventAt > conversation.lastMessageAt
                    ? eventAt
                    : conversation.lastMessageAt,
                lastMessagePreview: content.body.slice(0, 140),
                ...(optedOut ? { optedOut: true, optedOutAt: eventAt } : {}),
                ...(optedIn ? { optedOut: false, optInSource: "WHATSAPP_INBOUND", optInAt: eventAt } : {}),
              },
            });
          }

          await prisma.whatsAppMessage.create({
            data: {
              connectionId: connection.id,
              conversationId: conversation.id,
              externalMessageId: extId,
              direction: "INBOUND",
              messageType: content.messageType,
              toPhone: normalizedPhone,
              body: content.body,
              mediaUrl: content.mediaUrl,
              mediaMimeType: content.mediaMimeType,
              mediaFilename: content.mediaFilename,
              status: "DELIVERED",
              providerEventAt: eventAt,
              companyId: conversation.companyId,
              contactId: conversation.contactId,
              enquiryId: conversation.enquiryId,
              createdAt: eventAt,
            },
          });

          if (optedOut || optedIn) {
            await prisma.whatsAppAuditLog.create({
              data: {
                conversationId: conversation.id,
                action: optedOut ? "OPT_OUT" : "OPT_IN",
                details: { source: "INBOUND_KEYWORD", body: content.body },
              },
            });
          }

          await prisma.integrationLog.create({
            data: {
              provider: "WHATSAPP",
              eventType: "INBOUND_MESSAGE",
              externalId: extId,
              status: "SUCCESS",
              message: `Inbound WhatsApp from ${normalizedPhone} stored in conversation ${conversation.id}`,
            },
          });

          processedMessages++;
        }

        // Notify active org users over realtime relay if configured
        if (processedMessages > 0 || processedStatuses > 0) {
          const orgUsers = await prisma.user.findMany({
            where: { isActive: true },
            select: { id: true },
          });
          await publishRealtime(["whatsapp"], orgUsers.map((u) => u.id)).catch(() => {});
        }
      });
    }
  }

  return { processedMessages, processedStatuses, duplicatesIgnored };
}
