import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test, afterEach } from "node:test";
import { runInNewContext } from "node:vm";
import { prisma, systemPrisma } from "../src/lib/prisma";
import { processDueReminders } from "../src/lib/reminder-worker";
import { GET as cron } from "../src/app/api/cron/reminders/route";

const restores: Array<() => void> = [];
function stub(target: object, name: string, value: unknown) {
  const saved = Reflect.get(target, name);
  Reflect.set(target, name, value);
  restores.push(() => Reflect.set(target, name, saved));
}
afterEach(() => { for (const restore of restores.splice(0).reverse()) restore(); });

test("scheduler rejects missing and incorrect secrets without processing data", async () => {
  const saved = process.env.CRON_SECRET;
  try {
    delete process.env.CRON_SECRET;
    assert.equal((await cron(new Request("https://crm.test/api/cron/reminders"))).status, 401);
    process.env.CRON_SECRET = "test-secret";
    assert.equal((await cron(new Request("https://crm.test/api/cron/reminders", { headers: { authorization: "Bearer wrong" } }))).status, 401);
    stub(prisma.reminder, "findMany", async () => []);
    stub(systemPrisma.organization, "findMany", async () => [{ id: "legacy-sivan-films" }]);
    assert.equal((await cron(new Request("https://crm.test/api/cron/reminders", { headers: { authorization: "Bearer test-secret" } }))).status, 200);
  } finally { if (saved === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = saved; }
});

test("subscribed reminders remain retryable when delivery credentials are missing", async () => {
  const saved = process.env.VAPID_PRIVATE_KEY;
  delete process.env.VAPID_PRIVATE_KEY;
  try {
    const updates: { data: { status: string; deliveredAt?: Date; snoozedUntil: Date }; where: { snoozedUntil?: Date } }[] = [];
    stub(prisma.reminder, "findMany", async (args: { where: { user: { isActive: boolean } } }) => {
      assert.equal(args.where.user.isActive, true);
      return [{ id: "r1", status: "PENDING", userId: "owner", updatedAt: new Date(), remindAt: new Date(), user: { pushSubscriptions: [{ id: "sub1" }] } }];
    });
    stub(prisma.reminder, "updateMany", async (args: typeof updates[number]) => { updates.push(args); return { count: 1 }; });
    stub(systemPrisma.organization, "findMany", async () => [{ id: "legacy-sivan-films" }]);
    assert.equal(await processDueReminders(), 0);
    assert.equal(updates[0].data.status, "SNOOZED");
    assert.equal(updates[1].where.snoozedUntil, updates[0].data.snoozedUntil);
    assert.equal(updates[1].data.status, "PENDING");
    assert.equal(updates[1].data.deliveredAt, undefined);
  } finally { if (saved === undefined) delete process.env.VAPID_PRIVATE_KEY; else process.env.VAPID_PRIVATE_KEY = saved; }
});

test("push displays branded device notification and confines clicks to CRM origin", async () => {
  const handlers = new Map<string, (event: unknown) => void>();
  type NotificationOptions = {
    icon: string;
    tag: string;
    silent?: boolean;
    vibrate?: number[];
    data: { url: string };
    actions?: { action: string; title: string }[];
  };
  let shown: { title: string; options: NotificationOptions } | undefined;
  let opened: string | undefined;
  let alarmMessage: { type: string; id: string } | undefined;
  runInNewContext(readFileSync(new URL("../public/sw.js", import.meta.url), "utf8"), {
    URL,
    self: {
      location: { origin: "https://crm.test" },
      addEventListener: (name: string, handler: (event: unknown) => void) => handlers.set(name, handler),
      registration: { showNotification: async (title: string, options: NotificationOptions) => { shown = { title, options }; } },
      clients: {
        matchAll: async () => [{ url: "https://crm.test/reminders", focused: true, postMessage: (message: { type: string; id: string }) => { alarmMessage = message; } }],
        openWindow: async (url: string) => { opened = url; },
      },
    },
  });
  let work: Promise<unknown> | undefined;
  const waitUntil = (promise: Promise<unknown>) => { work = promise; };
  handlers.get("push")!({ data: { json: () => ({ title: "Call ABC", body: "Due now", reminderId: "r1", url: "/follow-ups" }) }, waitUntil });
  await work;
  assert.equal(shown?.title, "Call ABC");
  assert.equal(shown?.options.icon, "/pwa/oits-crm-192.png");
  assert.equal(shown?.options.tag, "r1");
  assert.equal(Boolean(alarmMessage), false);
  assert.equal(shown?.options.actions, undefined);
  handlers.get("push")!({
    data: { json: () => ({ from: "123456", data: { crmReminder: "1", alarm: "1", title: "Firebase reminder", body: "Due now", reminderId: "r2", url: "/reminders", canCall: "1" } }) },
    waitUntil,
  });
  await work;
  assert.equal(shown?.title, "Firebase reminder");
  assert.equal(shown?.options.tag, "r2");
  assert.equal(shown?.options.silent, false);
  assert.equal(shown?.options.vibrate?.join(","), "300,150,300,150,450");
  assert.equal(alarmMessage?.id, "r2");
  assert.equal(alarmMessage?.type, "crm-reminder-alarm");
  assert.equal(JSON.stringify(shown?.options.actions), JSON.stringify([{ action: "call", title: "Call" }]));
  assert.equal(shown?.options.data.url, "/reminders/r2/call");
  for (const action of ["call", ""]) {
    handlers.get("notificationclick")!({ action, notification: { close() {}, data: shown?.options.data }, waitUntil });
    await work;
    assert.equal(opened, "https://crm.test/reminders/r2/call");
  }
  handlers.get("notificationclick")!({ notification: { close() {}, data: { url: "https://evil.test" } }, waitUntil });
  await work;
  assert.equal(opened, "https://crm.test/reminders");
  handlers.get("notificationclick")!({ notification: { close() {}, data: { url: "/follow-ups" } }, waitUntil });
  await work;
  assert.equal(opened, "https://crm.test/follow-ups");
});
