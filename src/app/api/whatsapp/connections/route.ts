import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const createConnectionSchema = z.object({
  provider: z.enum(["META_CLOUD", "TWILIO", "SANDBOX"]).default("META_CLOUD"),
  accountId: z.string().trim().min(1, "Account / WABA ID is required"),
  phoneNumberId: z.string().trim().min(1, "Phone number ID is required"),
  displayPhone: z.string().trim().default(""),
  secretRef: z.string().trim().min(1).default("WHATSAPP_ACCESS_TOKEN"),
  verifyTokenRef: z.string().trim().min(1).default("WHATSAPP_WEBHOOK_VERIFY_TOKEN"),
});

function isAdminUser(user: { isOwner: boolean; role: string; orgRole?: string | null }) {
  return user.isOwner || user.role === "FOUNDER_ADMIN" || user.orgRole === "FOUNDER";
}

export async function GET() {
  const { user, errorResponse } = await requireAuth("integrations:read");
  if (errorResponse) return errorResponse;

  try {
    const connections = await prisma.whatsAppConnection.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        provider: true,
        accountId: true,
        phoneNumberId: true,
        displayPhone: true,
        connectionState: true,
        healthStatus: true,
        lastWebhookAt: true,
        lastError: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return NextResponse.json({
      connections,
      canManage: isAdminUser(user),
      webhookUrl: "/api/webhooks/whatsapp",
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuth("integrations:write");
  if (errorResponse) return errorResponse;
  if (!isAdminUser(user)) {
    return NextResponse.json(
      { error: "Only administrators can manage WhatsApp connections." },
      { status: 403 },
    );
  }

  try {
    const body = await request.json();
    const parsed = createConnectionSchema.parse(body);

    const existing = await prisma.whatsAppConnection.findFirst({
      where: { provider: parsed.provider, phoneNumberId: parsed.phoneNumberId },
    });

    const connection = existing
      ? await prisma.whatsAppConnection.update({
          where: { id: existing.id },
          data: {
            accountId: parsed.accountId,
            displayPhone: parsed.displayPhone,
            secretRef: parsed.secretRef,
            verifyTokenRef: parsed.verifyTokenRef,
            connectionState: "CONNECTED",
            healthStatus: "HEALTHY",
            lastError: null,
          },
        })
      : await prisma.whatsAppConnection.create({
          data: {
            provider: parsed.provider,
            accountId: parsed.accountId,
            phoneNumberId: parsed.phoneNumberId,
            displayPhone: parsed.displayPhone,
            secretRef: parsed.secretRef,
            verifyTokenRef: parsed.verifyTokenRef,
            connectionState: "CONNECTED",
            healthStatus: "HEALTHY",
          },
        });

    await prisma.whatsAppAuditLog.create({
      data: {
        userId: user.id,
        action: "CONNECT",
        details: {
          connectionId: connection.id,
          provider: connection.provider,
          phoneNumberId: connection.phoneNumberId,
        },
      },
    });

    return NextResponse.json(
      {
        connection: {
          id: connection.id,
          provider: connection.provider,
          accountId: connection.accountId,
          phoneNumberId: connection.phoneNumberId,
          displayPhone: connection.displayPhone,
          connectionState: connection.connectionState,
          healthStatus: connection.healthStatus,
          lastWebhookAt: connection.lastWebhookAt,
          lastError: connection.lastError,
        },
      },
      { status: existing ? 200 : 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
