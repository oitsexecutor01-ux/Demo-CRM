import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { systemPrisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-helpers";
import { isLeadership } from "@/lib/organization";
import {
  buildServiceCatalogForCategory,
  getBusinessCategoryPreset,
  onboardingCategorySchema,
} from "@/lib/business-categories";

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;

  if (!user.isOwner && !isLeadership(user)) {
    return NextResponse.json(
      { error: "Only the company owner or leadership can set up the business category." },
      { status: 403 },
    );
  }

  try {
    const input = onboardingCategorySchema.parse(await request.json());
    const customBusinessCategory = input.category === "OTHER" ? input.customCategory.trim() : "";
    const preset = getBusinessCategoryPreset(input.category);
    const enabledFeatures = [...new Set(input.enabledFeatures ?? preset?.recommendedFeatures ?? [])];
    const presetCategories = buildServiceCatalogForCategory(input.category);

    const catalogId = user.organizationId === "legacy-sivan-films" ? "main" : `catalog:${user.organizationId}`;

    const result = await systemPrisma.$transaction(async (tx) => {
      const organization = await tx.organization.update({
        where: { id: user.organizationId },
        data: {
          businessCategory: input.category,
          customBusinessCategory,
          enabledFeatures,
          featuresConfigured: true,
          onboardingCompleted: true,
        },
        select: {
          id: true,
          name: true,
          businessCategory: true,
          customBusinessCategory: true,
          enabledFeatures: true,
          featuresConfigured: true,
          onboardingCompleted: true,
        },
      });

      const existingCatalog = await tx.serviceCatalog.findUnique({ where: { id: catalogId } });
      let categoriesSeeded = false;

      if (!existingCatalog) {
        await tx.serviceCatalog.create({
          data: {
            id: catalogId,
            organizationId: user.organizationId,
            categories: presetCategories as unknown as Prisma.InputJsonValue,
          },
        });
        categoriesSeeded = true;
      } else {
        const isEmpty = !Array.isArray(existingCatalog.categories) || existingCatalog.categories.length === 0;
        if (isEmpty || input.overwriteCatalog) {
          await tx.serviceCatalog.update({
            where: { id: catalogId },
            data: {
              categories: presetCategories as unknown as Prisma.InputJsonValue,
              version: { increment: 1 },
            },
          });
          categoriesSeeded = true;
        }
      }

      return { organization, categoriesSeeded };
    });

    return NextResponse.json({
      ok: true,
      organization: result.organization,
      categoriesSeeded: result.categoriesSeeded,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
