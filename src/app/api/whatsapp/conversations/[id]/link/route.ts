import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { publishRealtime } from "@/lib/realtime/publish";

const linkSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("EXISTING"),
    recordType: z.enum(["ENQUIRY", "CLIENT", "COMPANY", "CONTACT", "DATA_RECORD"]),
    recordId: z.string().trim().min(1),
  }),
  z.object({
    mode: z.literal("CREATE_ENQUIRY"),
    companyName: z.string().trim().min(1, "Company or customer name is required"),
    contactName: z.string().trim().min(1, "Contact name is required"),
    enquiryTitle: z.string().trim().min(1, "Enquiry title is required"),
    ownerId: z.string().trim().optional().nullable(),
  }),
]);

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { user, errorResponse } = await requireAuth("integrations:write");
  if (errorResponse) return errorResponse;

  try {
    const { id } = await context.params;
    const raw = await request.json();
    const parsed = linkSchema.parse(raw);

    const conversation = await prisma.whatsAppConversation.findUnique({ where: { id } });
    if (!conversation) {
      return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
    }

    const result = await prisma.$transaction(async (tx) => {
      let updateFields: {
        linkedRecordType: string;
        linkedRecordId: string;
        companyId: string | null;
        contactId: string | null;
        enquiryId: string | null;
        clientId: string | null;
        dataRecordId: string | null;
        ownerId?: string | null;
      };

      if (parsed.mode === "CREATE_ENQUIRY") {
        // Create Company + Contact + Enquiry for review; never auto-mark as Client
        const ownerId = parsed.ownerId === undefined ? conversation.ownerId ?? user.id : parsed.ownerId;
        const company = await tx.company.create({
          data: {
            name: parsed.companyName,
            normalizedName: parsed.companyName.trim().toLowerCase(),
            source: "WhatsApp",
            assignedStaffId: ownerId,
          },
        });
        const contact = await tx.contact.create({
          data: {
            companyId: company.id,
            name: parsed.contactName,
            phone: conversation.phone,
            whatsappNumber: conversation.phone,
            isPrimary: true,
          },
        });
        const enquiry = await tx.enquiry.create({
          data: {
            title: parsed.enquiryTitle,
            service: "WhatsApp Enquiry",
            requirement: conversation.lastMessagePreview || parsed.enquiryTitle,
            companyId: company.id,
            contactId: contact.id,
            ownerId,
          },
        });

        updateFields = {
          linkedRecordType: "ENQUIRY",
          linkedRecordId: enquiry.id,
          companyId: company.id,
          contactId: contact.id,
          enquiryId: enquiry.id,
          clientId: null,
          dataRecordId: null,
          ownerId,
        };
      } else {
        let companyId: string | null = null;
        let contactId: string | null = null;
        let enquiryId: string | null = null;
        let clientId: string | null = null;
        let dataRecordId: string | null = null;

        if (parsed.recordType === "ENQUIRY") {
          const enq = await tx.enquiry.findUnique({ where: { id: parsed.recordId } });
          if (!enq) throw new Error("Enquiry not found.");
          enquiryId = enq.id;
          companyId = enq.companyId;
          contactId = enq.contactId;
        } else if (parsed.recordType === "CLIENT") {
          const client = await tx.client.findUnique({ where: { id: parsed.recordId } });
          if (!client) throw new Error("Client not found.");
          clientId = client.id;
          companyId = client.companyId;
        } else if (parsed.recordType === "COMPANY") {
          const company = await tx.company.findUnique({ where: { id: parsed.recordId } });
          if (!company) throw new Error("Company not found.");
          companyId = company.id;
        } else if (parsed.recordType === "CONTACT") {
          const contact = await tx.contact.findUnique({ where: { id: parsed.recordId } });
          if (!contact) throw new Error("Contact not found.");
          contactId = contact.id;
          companyId = contact.companyId;
        } else if (parsed.recordType === "DATA_RECORD") {
          const dataRec = await tx.dataRecord.findUnique({ where: { id: parsed.recordId } });
          if (!dataRec) throw new Error("Data Collection record not found.");
          dataRecordId = dataRec.id;
        }

        updateFields = {
          linkedRecordType: parsed.recordType,
          linkedRecordId: parsed.recordId,
          companyId,
          contactId,
          enquiryId,
          clientId,
          dataRecordId,
        };
      }

      const updatedConv = await tx.whatsAppConversation.update({
        where: { id },
        data: updateFields,
      });

      await tx.whatsAppMessage.updateMany({
        where: { conversationId: id },
        data: {
          companyId: updateFields.companyId,
          contactId: updateFields.contactId,
          enquiryId: updateFields.enquiryId,
        },
      });

      await tx.whatsAppAuditLog.create({
        data: {
          conversationId: id,
          userId: user.id,
          action: "LINK_RECORD",
          details: {
            mode: parsed.mode,
            linkedRecordType: updateFields.linkedRecordType,
            linkedRecordId: updateFields.linkedRecordId,
          },
        },
      });

      return updatedConv;
    });

    const orgUsers = await prisma.user.findMany({
      where: { isActive: true },
      select: { id: true },
    });
    await publishRealtime(["whatsapp"], orgUsers.map((u) => u.id)).catch(() => {});

    return NextResponse.json({ conversation: result });
  } catch (error) {
    return handleApiError(error);
  }
}
