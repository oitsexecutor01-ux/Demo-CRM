import { organizationAllowsAccess } from "./organization-status";
import { withOrganization } from "./tenant-context";
import { configureWebPush, sendDevicePush } from "./web-push";
import { notifyRealtimeOwners } from "./realtime/publish";
import { prisma, systemPrisma } from "./prisma";

let workerTimer: NodeJS.Timeout | null = null;
let isProcessing = false;

export async function processDueReminders(organizationId?: string): Promise<number> {
  if (organizationId) return await organizationAllowsAccess(organizationId) ? withOrganization(organizationId, processOrganizationReminders) : 0;
  let total = 0;
  const organizations = await systemPrisma.organization.findMany({ where: { isSuspended: false }, select: { id: true } });
  for (const organization of organizations) total += await withOrganization(organization.id, processOrganizationReminders);
  return total;
}
async function processOrganizationReminders(): Promise<number> {
  if (isProcessing) return 0;
  isProcessing = true;

  try {
    const now = new Date();
    const dueReminders = await prisma.reminder.findMany({
      where: {
        status: { in: ["PENDING", "SNOOZED"] },
        remindAt: { lte: now },
        OR: [{ snoozedUntil: null }, { snoozedUntil: { lte: now } }],
        user: { isActive: true },
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            pushSubscriptions: true,
          },
        },
      },
      orderBy: { remindAt: "asc" },
      take: 50,
    });

    if (dueReminders.length === 0) return 0;

    const pushReady = configureWebPush();
    const webhookUrl = process.env.REMINDER_WEBHOOK_URL;
    let processedCount = 0;

    for (const reminder of dueReminders) {
      const leaseUntil = new Date(Date.now() + 120000);
      const claimed = await prisma.reminder.updateMany({
        where: { id: reminder.id, status: reminder.status || "PENDING", remindAt: reminder.remindAt, userId: reminder.userId, updatedAt: reminder.updatedAt },
        data: {
          status: "SNOOZED",
          snoozedUntil: leaseUntil,
        },
      });

      if (claimed.count === 0) continue;
      let retry = reminder.user.pushSubscriptions.length > 0 && !pushReady;

      if (pushReady && reminder.user.pushSubscriptions.length > 0) {
        const payload = JSON.stringify({
          title: reminder.title,
          body: reminder.message || "OITS CRM Reminder",
          url: reminder.followUpId
            ? "/follow-ups"
            : "/reminders",
          reminderId: reminder.id,
          alarm: "1",
          ...(reminder.callPhone ? { canCall: "1" } : {}),
        });

        for (const sub of reminder.user.pushSubscriptions) {
          // Do not send to an old owner after a reassignment/account change.
          const current = await prisma.pushSubscription.findFirst({ where: { id: sub.id, userId: reminder.userId } });
          if (current && await sendDevicePush(current, payload, 3600, true) === "retry") retry = true;
        }
      }

      await prisma.reminder.updateMany({
        where: { id: reminder.id, status: "SNOOZED", snoozedUntil: leaseUntil, userId: reminder.userId, remindAt: reminder.remindAt },
        data: retry ? { status: "PENDING", snoozedUntil: new Date(Date.now() + 60000) }
          : { status: "DELIVERED", deliveredAt: new Date(), snoozedUntil: null },
      });
      if (retry) continue;
      processedCount += 1;
      await notifyRealtimeOwners("reminders", [reminder.userId]).catch(() => {});

      if (webhookUrl) {
        await fetch(webhookUrl, {
          method: "POST",
          signal: AbortSignal.timeout(10000),
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            reminderId: reminder.id,
            title: reminder.title,
            message: reminder.message,
            userEmail: reminder.user.email,
            remindAt: reminder.remindAt,
          }),
        }).catch(() => {});
      }
    }

    return processedCount;
  } catch (error) {
    console.error("[Reminder Worker Error]:", error);
    return 0;
  } finally {
    isProcessing = false;
  }
}

export function startReminderWorker(intervalMs = 30000) {
  if (workerTimer) return;
  workerTimer = setInterval(() => {
    void processDueReminders();
  }, intervalMs);
  if (typeof workerTimer.unref === "function") {
    workerTimer.unref();
  }
}
