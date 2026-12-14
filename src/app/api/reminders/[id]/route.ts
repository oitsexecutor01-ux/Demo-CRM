import { withRealtime } from "@/lib/realtime/publish";
import { crmReadScopes } from "@/lib/org-access";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { reminderActionSchema } from "@/lib/validators";
import { handleApiError } from "@/lib/api-helpers";
import { assertWorkOwner } from "@/lib/work-access";
import { parseIstDateTime } from "@/lib/timezone";

async function PATCHHandler(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { user, errorResponse } = await requireAuth("reminders:write");
  if (errorResponse) return errorResponse;

  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = reminderActionSchema.parse(body);

    const where = { id, AND: [(await crmReadScopes(user)).reminder] };
    const existing = await prisma.reminder.findUnique({ where });
    if (!existing) {
      return NextResponse.json({ error: "Reminder not found." }, { status: 404 });
    }

    assertWorkOwner(user, existing.userId);
    const respond = <T extends { callPhone: string | null }>(reminder: T) =>
      NextResponse.json({ reminder: existing.userId === user.id ? reminder : { ...reminder, callPhone: null } });

    if (parsed.action === "COMPLETE") {
      const updated = await prisma.reminder.update({
        where,
        data: { status: "COMPLETED", completedAt: new Date() },
      });
      return respond(updated);
    }

    if (parsed.action === "SNOOZE") {
      const snoozeMins = parsed.snoozeMinutes ?? 10;
      const nextTime = new Date(Date.now() + snoozeMins * 60 * 1000);
      const updated = await prisma.reminder.update({
        where,
        data: {
          status: "PENDING",
          remindAt: nextTime,
          snoozedUntil: nextTime,
          deliveredAt: null,
          completedAt: null,
        },
      });
      return respond(updated);
    }

    // RESCHEDULE
    if (!parsed.newRemindAt) {
      return NextResponse.json({ error: "New reminder time is required." }, { status: 400 });
    }
    const newRemindAt = parseIstDateTime(parsed.newRemindAt);
    if (Number.isNaN(newRemindAt.getTime())) {
      return NextResponse.json({ error: "Invalid reminder date/time." }, { status: 400 });
    }

    const updated = await prisma.reminder.update({
      where,
      data: {
        status: "PENDING",
        remindAt: newRemindAt,
        snoozedUntil: null,
        deliveredAt: null,
        completedAt: null,
      },
    });
    return respond(updated);
  } catch (error) {
    return handleApiError(error);
  }
}

async function DELETEHandler(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { user, errorResponse } = await requireAuth("reminders:write");
  if (errorResponse) return errorResponse;

  try {
    const { id } = await context.params;
    const where = { id, AND: [(await crmReadScopes(user)).reminder] };
    const existing = await prisma.reminder.findUnique({ where });
    if (!existing) {
      return NextResponse.json({ error: "Reminder not found." }, { status: 404 });
    }
    assertWorkOwner(user, existing.userId);
    await prisma.reminder.delete({ where });
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error);
  }
}

export const PATCH = withRealtime("reminders", PATCHHandler);
export const DELETE = withRealtime("reminders", DELETEHandler);
