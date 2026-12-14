import { withRealtime } from "@/lib/realtime/publish";
import { z } from "zod";
import { deleteData } from "@/lib/delete-data";
import { dataFolders } from "@/lib/data-folders";
import { saveProfileContacts, profileContacts, primaryProfileContact } from "@/lib/profile-contact";
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { crmReadScopes } from "@/lib/org-access";
import { canManageDataRecord } from "@/lib/work-permissions";
import { hasUserPermission } from "@/lib/rbac";
import { createClientSchema, normalizeCompanyName } from "@/lib/validators";
import { ApiError, handleApiError } from "@/lib/api-helpers";
import { reminderDataOption, reminderDataSelect } from "@/lib/reminder-data";
import { campaignModel } from "@/lib/campaign-access";

export async function GET(request: Request) {
  const { user, errorResponse } = await requireAuth("leads:read");
  if (errorResponse) return errorResponse;
  try {
    const scope = await crmReadScopes(user);
    const params = new URL(request.url).searchParams;
    const search = params.get("search")?.trim();
    const folderId = params.get("folderId")?.trim();
    if (folderId && !await dataFolders().findFirst({ where: { id: folderId, ownerId: scope.ownerIds } })) throw new ApiError("Folder not found.", 404);
    if (params.get("view") === "reminder-picker") {
      const records = await prisma.dataRecord.findMany({
        where: { ownerId: scope.ownerIds, company: scope.sheetCompany, ...(folderId ? { folderId } : {}) },
        select: reminderDataSelect,
        orderBy: [{ company: { name: "asc" } }, { createdAt: "desc" }, { id: "asc" }],
      });
      return NextResponse.json({ records: records.map(reminderDataOption) }, {
        headers: { "Cache-Control": "private, no-store" },
      });
    }
    const records = await prisma.dataRecord.findMany({
      where: {
        ownerId: scope.ownerIds,
        ...(folderId ? { folderId } : {}),
        company: scope.sheetCompany,
        ...(search ? { OR: [
          ...["name", "city", "industry", "website"].map(field => ({ company: { [field]: { contains: search, mode: "insensitive" as const } } })),
          { company: { contacts: { some: { OR: ["name", "phone", "whatsappNumber", "email", "jobTitle"].map(field => ({ [field]: { contains: search, mode: "insensitive" as const } })) } } } },
          { owner: { name: { contains: search, mode: "insensitive" as const } } },
          ...["service", "agreedScope", "acceptedQuoteRef", "remark"].map(field => ({ payload: { path: [field], string_contains: search, mode: "insensitive" as const } })),
        ] } : {}),
      },
      include: { company: true, owner: { select: { name: true } }, lead: { where: scope.lead, select: { id: true } } },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({ records: records.map(record => ({
      ...record,
      canManage: hasUserPermission(user, "leads:write") && canManageDataRecord(user, record.ownerId, scope.ownerIds?.in),
    })) });
  } catch (error) { return handleApiError(error); }
}

async function POSTHandler(request: Request) {
  const { user, errorResponse } = await requireAuth("leads:write");
  if (errorResponse) return errorResponse;
  try {
    const body = await request.json();
    const parsed = createClientSchema.parse(body);
    const { campaignId } = z.object({ campaignId: z.string().trim().min(1).max(128).optional() }).parse(body);
    const record = await prisma.$transaction(async (tx) => {
      const scope = await crmReadScopes(user, tx);
      if (campaignId && !await campaignModel(tx).findFirst({ where: { id: campaignId, ownerId: scope.ownerIds }, select: { id: true } })) {
        throw new ApiError("Campaign not found.", 404);
      }
      let company;
      if (parsed.mode === "EXISTING_COMPANY") {
        if (!parsed.companyId) throw new ApiError("Please select a company.");
        company = await tx.company.findUnique({ where: { id: parsed.companyId, AND: [scope.company] } });
        if (!company) throw new ApiError("Company not found.", 404);
      } else {
        if (!parsed.companyName || parsed.companyName.trim().length < 2) throw new ApiError("Company name is required.");
        const normalizedName = normalizeCompanyName(parsed.companyName);
        company = await tx.company.findFirst({ where: { normalizedName, AND: [scope.company] } });
        if (!company) company = await tx.company.create({ data: {
          name: parsed.companyName.trim(), normalizedName,
          industry: parsed.industry, city: parsed.city, assignedStaffId: user.id, source: "Data",
        } });
      }
      // Both existing-company lookups already enforce scope.company, including
      // the full reporting subtree. A legacy owner-only check blocks superiors.
      await saveProfileContacts(tx, company.id, parsed);
      if (parsed.location || parsed.website) await tx.company.update({ where: { id: company.id }, data: {
        ...parsed.location, ...(parsed.website ? { website: parsed.website } : {}), ...(parsed.location ? { locationUpdatedById: user.id, locationUpdatedAt: new Date() } : {}),
      } });
      return tx.dataRecord.create({ data: {
        ownerId: user.id, companyId: company.id,
        ...(campaignId ? { campaigns: { create: { campaignId } } } : {}),
        payload: { ...parsed, contacts: profileContacts(parsed), contact: primaryProfileContact(parsed), companyId: company.id, companyName: company.name, industry: company.industry } as Prisma.InputJsonObject,
      } });
    }, {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      // Contact + GPS saves need several database round trips. The default
      // five-second transaction can expire before DataRecord is inserted.
      maxWait: 10000,
      timeout: 30000,
    });
    return NextResponse.json({ record }, { status: 201 });
  } catch (error) { return handleApiError(error); }
}

async function DELETEHandler(request: Request) {
  const { user, errorResponse } = await requireAuth("leads:write");
  if (errorResponse) return errorResponse;
  try {
    z.object({ confirm: z.literal(true) }).strict().parse(await request.json());
    return NextResponse.json(await deleteData(user));
  } catch (error) { return handleApiError(error); }
}

export const POST = withRealtime("data", POSTHandler);
export const DELETE = withRealtime("data", DELETEHandler);
