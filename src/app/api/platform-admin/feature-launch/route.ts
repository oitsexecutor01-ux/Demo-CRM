import { NextResponse } from "next/server";
import { z } from "zod";
import { systemPrisma as db } from "@/lib/prisma";
import { getPlatformAdmin, requirePlatformAdmin } from "@/lib/platform-admin-auth";
import { handleApiError } from "@/lib/api-helpers";
import { hasUserPermission } from "@/lib/rbac";
import {
  PRODUCTION_AVAILABLE_NOTIFICATION_MESSAGE,
  PRODUCTION_AVAILABLE_NOTIFICATION_TITLE,
  PRODUCTION_FEATURE_KEY,
} from "@/lib/feature-launch";

const launchActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("launch_selected"),
    userIds: z.array(z.string().min(1)).min(1, "Select at least one user to launch Production."),
  }),
  z.object({
    action: z.literal("launch_all"),
  }),
  z.object({
    action: z.literal("disable"),
  }),
]);

export async function GET() {
  const denied = await requirePlatformAdmin();
  if (denied) return denied;

  try {
    const [launch, companies] = await Promise.all([
      db.featureLaunch.findUnique({
        where: { key: PRODUCTION_FEATURE_KEY },
        include: { accesses: { select: { userId: true, organizationId: true, grantedAt: true } } },
      }),
      db.organization.findMany({
        orderBy: [{ name: "asc" }],
        select: {
          id: true,
          name: true,
          isSuspended: true,
          users: {
            where: { archivedAt: null },
            orderBy: [{ isOwner: "desc" }, { name: "asc" }],
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
              roleTitle: true,
              isOwner: true,
              manageTeam: true,
              permissions: true,
              isActive: true,
              organizationId: true,
            },
          },
        },
      }),
    ]);

    const selectedSet = new Set((launch?.accesses ?? []).map((a) => a.userId));
    const mode = launch?.mode ?? "DISABLED";

    return NextResponse.json(
      {
        feature: {
          key: PRODUCTION_FEATURE_KEY,
          mode,
          launchedAt: launch?.launchedAt ?? null,
          launchedByEmail: launch?.launchedByEmail ?? null,
          selectedUserIds: [...selectedSet],
        },
        companies: companies.map((company) => ({
          id: company.id,
          name: company.name,
          isSuspended: company.isSuspended,
          users: company.users.map((u) => {
            const hasRolePermission = hasUserPermission(u, "production:read");
            const hasAccess =
              u.isActive &&
              !company.isSuspended &&
              hasRolePermission &&
              (mode === "ALL_USERS" || (mode === "SELECTED_USERS" && selectedSet.has(u.id)));
            return {
              id: u.id,
              name: u.name,
              email: u.email,
              role: u.role,
              roleTitle: u.roleTitle,
              isOwner: u.isOwner,
              isActive: u.isActive,
              hasRolePermission,
              isSelected: selectedSet.has(u.id),
              hasAccess,
            };
          }),
        })),
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  const denied = await requirePlatformAdmin(request);
  if (denied) return denied;

  try {
    const admin = await getPlatformAdmin();
    const adminEmail = admin?.email || "platform-admin";
    const body = launchActionSchema.parse(await request.json());

    if (body.action === "disable") {
      await db.$transaction(async (tx) => {
        await tx.featureLaunch.upsert({
          where: { key: PRODUCTION_FEATURE_KEY },
          create: { key: PRODUCTION_FEATURE_KEY, mode: "DISABLED", launchedAt: null, launchedByEmail: null },
          update: { mode: "DISABLED", launchedAt: null, launchedByEmail: null },
        });
        await tx.featureLaunchAccess.deleteMany({ where: { featureKey: PRODUCTION_FEATURE_KEY } });
      });
      return NextResponse.json({ success: true, mode: "DISABLED", notifiedCount: 0 });
    }

    if (body.action === "launch_selected") {
      const uniqueIds = [...new Set(body.userIds)];
      const users = await db.user.findMany({
        where: { id: { in: uniqueIds }, archivedAt: null },
        select: {
          id: true,
          organizationId: true,
          role: true,
          roleTitle: true,
          isOwner: true,
          manageTeam: true,
          permissions: true,
          isActive: true,
          organization: { select: { isSuspended: true } },
        },
      });
      if (!users.length) {
        return NextResponse.json({ error: "No valid users found for selection." }, { status: 400 });
      }

      const existingAccesses = await db.featureLaunchAccess.findMany({
        where: { featureKey: PRODUCTION_FEATURE_KEY },
        select: { userId: true },
      });
      const previouslySelected = new Set(existingAccesses.map((a) => a.userId));

      const notifiedUsers = users.filter(
        (u) =>
          u.isActive &&
          !u.organization.isSuspended &&
          hasUserPermission(u, "production:read") &&
          !previouslySelected.has(u.id),
      );

      await db.$transaction(async (tx) => {
        await tx.featureLaunch.upsert({
          where: { key: PRODUCTION_FEATURE_KEY },
          create: {
            key: PRODUCTION_FEATURE_KEY,
            mode: "SELECTED_USERS",
            launchedAt: new Date(),
            launchedByEmail: adminEmail,
          },
          update: {
            mode: "SELECTED_USERS",
            launchedAt: new Date(),
            launchedByEmail: adminEmail,
          },
        });

        await tx.featureLaunchAccess.deleteMany({
          where: {
            featureKey: PRODUCTION_FEATURE_KEY,
            userId: { notIn: users.map((u) => u.id) },
          },
        });

        for (const u of users) {
          await tx.featureLaunchAccess.upsert({
            where: {
              featureKey_userId: { featureKey: PRODUCTION_FEATURE_KEY, userId: u.id },
            },
            create: {
              featureKey: PRODUCTION_FEATURE_KEY,
              userId: u.id,
              organizationId: u.organizationId,
              grantedByEmail: adminEmail,
            },
            update: {
              organizationId: u.organizationId,
              grantedByEmail: adminEmail,
            },
          });
        }

        if (notifiedUsers.length) {
          await tx.inAppNotification.createMany({
            data: notifiedUsers.map((u) => ({
              organizationId: u.organizationId,
              userId: u.id,
              title: PRODUCTION_AVAILABLE_NOTIFICATION_TITLE,
              message: PRODUCTION_AVAILABLE_NOTIFICATION_MESSAGE,
              href: "/production",
              featureKey: PRODUCTION_FEATURE_KEY,
            })),
          });
        }
      });

      return NextResponse.json({
        success: true,
        mode: "SELECTED_USERS",
        selectedCount: users.length,
        notifiedCount: notifiedUsers.length,
      });
    }

    // launch_all
    const allActiveUsers = await db.user.findMany({
      where: {
        isActive: true,
        archivedAt: null,
        organization: { isSuspended: false },
      },
      select: {
        id: true,
        organizationId: true,
        role: true,
        roleTitle: true,
        isOwner: true,
        manageTeam: true,
        permissions: true,
      },
    });

    const eligibleUsers = allActiveUsers.filter((u) => hasUserPermission(u, "production:read"));
    const existingNotifications = eligibleUsers.length
      ? await db.inAppNotification.findMany({
          where: {
            featureKey: PRODUCTION_FEATURE_KEY,
            userId: { in: eligibleUsers.map((u) => u.id) },
          },
          select: { userId: true },
        })
      : [];
    const alreadyNotified = new Set(existingNotifications.map((n) => n.userId));
    const toNotify = eligibleUsers.filter((u) => !alreadyNotified.has(u.id));

    await db.$transaction(async (tx) => {
      await tx.featureLaunch.upsert({
        where: { key: PRODUCTION_FEATURE_KEY },
        create: {
          key: PRODUCTION_FEATURE_KEY,
          mode: "ALL_USERS",
          launchedAt: new Date(),
          launchedByEmail: adminEmail,
        },
        update: {
          mode: "ALL_USERS",
          launchedAt: new Date(),
          launchedByEmail: adminEmail,
        },
      });

      if (toNotify.length) {
        await tx.inAppNotification.createMany({
          data: toNotify.map((u) => ({
            organizationId: u.organizationId,
            userId: u.id,
            title: PRODUCTION_AVAILABLE_NOTIFICATION_TITLE,
            message: PRODUCTION_AVAILABLE_NOTIFICATION_MESSAGE,
            href: "/production",
            featureKey: PRODUCTION_FEATURE_KEY,
          })),
        });
      }
    });

    return NextResponse.json({
      success: true,
      mode: "ALL_USERS",
      eligibleCount: eligibleUsers.length,
      notifiedCount: toNotify.length,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
