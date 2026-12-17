import { NextResponse } from "next/server";
import { z } from "zod";
import { systemPrisma as db } from "@/lib/prisma";
import { getPlatformAdmin, requirePlatformAdmin } from "@/lib/platform-admin-auth";
import { handleApiError } from "@/lib/api-helpers";

const createAnnouncementSchema = z.object({
  category: z.enum(["NEW_FEATURE", "FESTIVAL_GREETING", "GENERAL_UPDATE"]),
  title: z.string().trim().min(2, "Title is required.").max(160),
  message: z.string().trim().min(2, "Message is required.").max(2000),
  audience: z.enum(["EVERYONE", "SELECTED_USERS"]),
  userIds: z.array(z.string().min(1)).optional(),
});

export async function GET(request: Request) {
  const denied = await requirePlatformAdmin();
  if (denied) return denied;

  try {
    const includeTargets = new URL(request.url).searchParams.get("includeTargets") === "1";

    const [announcements, companies] = await Promise.all([
      db.announcement.findMany({
        orderBy: [{ publishedAt: "desc" }],
        take: 50,
        include: {
          _count: { select: { recipients: true } },
        },
      }),
      includeTargets
        ? db.organization.findMany({
            orderBy: [{ name: "asc" }],
            select: {
              id: true,
              name: true,
              isSuspended: true,
              users: {
                where: { archivedAt: null, isActive: true },
                orderBy: [{ isOwner: "desc" }, { name: "asc" }],
                select: { id: true, name: true, email: true, role: true, roleTitle: true, isOwner: true },
              },
            },
          })
        : Promise.resolve(undefined),
    ]);

    return NextResponse.json(
      {
        announcements: announcements.map((a) => ({
          id: a.id,
          category: a.category,
          title: a.title,
          message: a.message,
          audience: a.audience,
          publishedByEmail: a.publishedByEmail,
          publishedAt: a.publishedAt,
          recipientCount: a._count.recipients,
        })),
        ...(companies ? { companies } : {}),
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
    const body = createAnnouncementSchema.parse(await request.json());

    let selectedUsers: { id: string; organizationId: string }[] = [];
    if (body.audience === "SELECTED_USERS") {
      const uniqueIds = [...new Set(body.userIds ?? [])];
      if (!uniqueIds.length) {
        return NextResponse.json(
          { error: "Select at least one user when targeting Selected Users." },
          { status: 400 },
        );
      }
      selectedUsers = await db.user.findMany({
        where: { id: { in: uniqueIds }, archivedAt: null },
        select: { id: true, organizationId: true },
      });
      if (!selectedUsers.length) {
        return NextResponse.json({ error: "No valid users found for selection." }, { status: 400 });
      }
    }

    // Announcements NEVER modify FeatureLaunch, FeatureLaunchAccess, or user permissions.
    const announcement = await db.announcement.create({
      data: {
        category: body.category,
        title: body.title,
        message: body.message,
        audience: body.audience,
        publishedByEmail: adminEmail,
        ...(body.audience === "SELECTED_USERS"
          ? {
              recipients: {
                createMany: {
                  data: selectedUsers.map((u) => ({
                    userId: u.id,
                    organizationId: u.organizationId,
                  })),
                },
              },
            }
          : {}),
      },
      include: {
        _count: { select: { recipients: true } },
      },
    });

    return NextResponse.json(
      {
        announcement: {
          id: announcement.id,
          category: announcement.category,
          title: announcement.title,
          message: announcement.message,
          audience: announcement.audience,
          publishedByEmail: announcement.publishedByEmail,
          publishedAt: announcement.publishedAt,
          recipientCount: announcement._count.recipients,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
