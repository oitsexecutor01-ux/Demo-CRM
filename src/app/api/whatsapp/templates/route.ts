import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const createTemplateSchema = z.object({
  name: z.string().trim().min(1).regex(/^[a-z0-9_]+$/, "Use lowercase letters, numbers, and underscores only"),
  language: z.string().trim().min(2).default("en"),
  category: z.enum(["UTILITY", "MARKETING", "AUTHENTICATION"]).default("UTILITY"),
  body: z.string().trim().min(1),
  approvalState: z.enum(["APPROVED", "PENDING", "REJECTED"]).default("APPROVED"),
});

const DEFAULT_TEMPLATES = [
  {
    name: "hello_world",
    language: "en_US",
    category: "UTILITY",
    body: "Welcome and congratulations!! This message demonstrates your ability to send a WhatsApp message notification from the Cloud API.",
    approvalState: "APPROVED",
  },
  {
    name: "enquiry_follow_up",
    language: "en",
    category: "UTILITY",
    body: "Hello! Thank you for contacting us regarding your enquiry. Please reply here so our team can assist you.",
    approvalState: "APPROVED",
  },
];

export async function GET() {
  const { errorResponse } = await requireAuth("integrations:read");
  if (errorResponse) return errorResponse;

  try {
    let templates = await prisma.whatsAppTemplate.findMany({
      orderBy: [{ approvalState: "asc" }, { name: "asc" }],
    });

    if (templates.length === 0) {
      await prisma.whatsAppTemplate.createMany({
        data: DEFAULT_TEMPLATES,
        skipDuplicates: true,
      });
      templates = await prisma.whatsAppTemplate.findMany({
        orderBy: [{ approvalState: "asc" }, { name: "asc" }],
      });
    }

    return NextResponse.json({ templates });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuth("integrations:write");
  if (errorResponse) return errorResponse;
  if (!user.isOwner && user.role !== "FOUNDER_ADMIN" && user.role !== "SALES_MANAGER") {
    return NextResponse.json({ error: "Only managers or admins can register templates." }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = createTemplateSchema.parse(body);

    const template = await prisma.whatsAppTemplate.upsert({
      where: {
        organizationId_name_language: {
          organizationId: user.organizationId,
          name: parsed.name,
          language: parsed.language,
        },
      },
      update: {
        category: parsed.category,
        body: parsed.body,
        approvalState: parsed.approvalState,
      },
      create: {
        name: parsed.name,
        language: parsed.language,
        category: parsed.category,
        body: parsed.body,
        approvalState: parsed.approvalState,
      },
    });

    return NextResponse.json({ template }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
