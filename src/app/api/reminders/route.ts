import { withRealtime } from "@/lib/realtime/publish";
import { crmReadScopes } from "@/lib/org-access";
import { after, NextResponse } from "next/server";
import { withOrganization } from "@/lib/tenant-context";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { reminderDataOption, reminderDataSelect } from "@/lib/reminder-data";
import { forbiddenResponse, hasUserPermission } from "@/lib/rbac";
import { reminderSchema } from "@/lib/validators";
import { handleApiError } from "@/lib/api-helpers";
import { parseIstDateTime } from "@/lib/timezone";
import { processDueReminders } from "@/lib/reminder-worker";
import { logDateSchema } from "@/lib/daily-logs";
import { attendanceMonthSchema } from "@/lib/attendance";
import { calendarMonthRange, countCalendarDates, eventDay } from "@/lib/dashboard-calendar";

export async function GET(request: Request) {
  const response = await readReminders(request);
  if (response.status !== 503 || (await response.clone().json()).code !== "DATABASE_UNAVAILABLE") return response;

  await new Promise<void>(resolve => setTimeout(resolve, 300));
  return readReminders(request);
}

async function readReminders(request: Request) {
  const { user, errorResponse } = await requireAuth("reminders:read");
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const day = searchParams.get("date") ? logDateSchema.parse(searchParams.get("date")) : undefined;
    const calendar = searchParams.get("calendar") === "true";
    const month = calendar ? calendarMonthRange(attendanceMonthSchema.parse(searchParams.get("month"))) : undefined;
    const status = searchParams.get("status")?.trim() || "";
    const dueOnly = searchParams.get("dueOnly") === "true";

    const processDelivery = () => processDueReminders(user.organizationId).catch(error => {
      console.error("[Reminders] Unable to check due deliveries:", error);
    });
    // The due-only client expects the latest delivered status before it reads.
    if (dueOnly && !calendar) await processDelivery();

    return await withOrganization(user.organizationId, async () => {
      const scope = await crmReadScopes(user);
      const where: Prisma.ReminderWhereInput = { AND: [scope.reminder] };
      if (month) {
        where.remindAt = { gte: month.start, lt: month.end };
      } else if (day) {
        const start = parseIstDateTime(`${day}T00:00`);
        where.remindAt = { gte: start, lt: new Date(start.getTime() + 86400000) };
      }
      if (status) {
        where.status = status as Prisma.EnumReminderStatusFilter;
      }
      if (dueOnly) {
        where.status = "DELIVERED";
        where.userId = user.id;
      }

      if (calendar) {
        const reminders = await prisma.reminder.findMany({ where, select: { remindAt: true } });
        return NextResponse.json({ counts: countCalendarDates(reminders.map(reminder => eventDay(reminder.remindAt))) }, { headers: { "Cache-Control": "private, no-store" } });
      }
      const reminders = await prisma.reminder.findMany({
        where,
        orderBy: [{ remindAt: "asc" }],
        include: {
          user: { select: { id: true, name: true } },
          followUp: {
            select: {
              id: true,
              title: true,
              dueAt: true,
              company: { select: { id: true, name: true } },
              enquiry: { where: scope.enquiry, select: { id: true, title: true } },
            },
          },
          appointment: {
            select: {
              id: true,
              title: true,
              startsAt: true,
              type: true,
              company: { select: { id: true, name: true } },
            },
          },
        },
      });

      if (!dueOnly) after(async () => { await processDelivery(); });
      return NextResponse.json({
        reminders: reminders.map(reminder => reminder.userId === user.id
          ? reminder
          : { ...reminder, callPhone: null }),
      });
    });
  } catch (error) {
    return handleApiError(error);
  }
}

async function POSTHandler(request: Request) {
  const { user, errorResponse } = await requireAuth("reminders:write");
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const parsed = reminderSchema.parse(body);

    const remindAt = parseIstDateTime(parsed.remindAt);
    if (Number.isNaN(remindAt.getTime())) {
      return NextResponse.json({ error: "Invalid reminder date/time." }, { status: 400 });
    }

    let companyName: string | null = null;
    let callPhone: string | null = null;
    if (parsed.dataRecordId) {
      if (!hasUserPermission(user, "leads:read")) return forbiddenResponse();
      const record = await withOrganization(user.organizationId, async () => {
        const scope = await crmReadScopes(user);
        return prisma.dataRecord.findFirst({
          where: { id: parsed.dataRecordId, ownerId: scope.ownerIds, company: scope.sheetCompany },
          select: reminderDataSelect,
        });
      });
      if (!record) return NextResponse.json({ error: "Data record not found." }, { status: 404 });
      const option = reminderDataOption(record);
      companyName = option.name;
      callPhone = option.callPhone;
    }

    const reminder = await prisma.reminder.create({
      data: {
        title: parsed.title,
        companyName,
        callPhone,
        message: parsed.message || null,
        remindAt,
        minutesBefore: parsed.minutesBefore,
        targetType: "CUSTOM",
        userId: user.id,
      },
    });

    return NextResponse.json({ reminder }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export const POST = withRealtime("reminders", POSTHandler);
