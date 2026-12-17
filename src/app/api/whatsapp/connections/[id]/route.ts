import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const patchConnectionSchema = z.object({
  action: z.enum(["RECONNECT", "DISCONNECT", "TEST_HEALTH"]),
  displayPhone: z.string().trim().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { user, errorResponse } = await requireAuth("integrations:write");
  if (errorResponse) return errorResponse;
  if (!user.isOwner && user.role !== "FOUNDER_ADMIN" && user.orgRole !== "FOUNDER") {
    return NextResponse.json(
      { error: "Only administrators can manage WhatsApp connections." },
      { status: 403 },
    );
  }

  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = patchConnectionSchema.parse(body);

    const existing = await prisma.whatsAppConnection.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Connection not found." }, { status: 404 });
    }

    const updateData =
      parsed.action === "DISCONNECT"
        ? { connectionState: "DISCONNECTED", healthStatus: "DISCONNECTED" }
        : parsed.action === "RECONNECT"
          ? {
              connectionState: "CONNECTED",
              healthStatus: "HEALTHY",
              lastError: null,
              ...(parsed.displayPhone !== undefined ? { displayPhone: parsed.displayPhone } : {}),
            }
          : {
              healthStatus: existing.connectionState === "CONNECTED" ? "HEALTHY" : "DISCONNECTED",
            };

    const updated = await prisma.whatsAppConnection.update({
      where: { id },
      data: updateData,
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
        updatedAt: true,
      },
    });

    await prisma.whatsAppAuditLog.create({
      data: {
        userId: user.id,
        action: parsed.action,
        details: { connectionId: id },
      },
    });

    return NextResponse.json({ connection: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
