import "./helpers/next-request-context";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { Prisma, type OrgRole, type UserRole } from "@prisma/client";
import { prisma, systemPrisma } from "../src/lib/prisma";
import { SESSION_COOKIE_NAME, signSessionToken } from "../src/lib/auth";
import { GET as listActivities } from "../src/app/api/activities/route";
import { GET as listClients } from "../src/app/api/clients/route";
import { GET as clientDetail } from "../src/app/api/clients/[id]/route";
import { GET as listCompanies } from "../src/app/api/companies/route";
import { GET as companyDetail } from "../src/app/api/companies/[id]/route";
import { GET as listContacts } from "../src/app/api/contacts/route";
import { GET as dashboard } from "../src/app/api/dashboard/route";
import { GET as listEnquiries } from "../src/app/api/enquiries/route";
import { GET as listFollowUps } from "../src/app/api/follow-ups/route";
import { PATCH as updateFollowUp } from "../src/app/api/follow-ups/[id]/route";
import { GET as listLeads } from "../src/app/api/leads/route";
import { GET as listQuotations } from "../src/app/api/quotations/route";
import { GET as listReminders } from "../src/app/api/reminders/route";
import { GET as reminderCalendar } from "../src/app/api/reminders/[id]/ics/route";
import { GET as reports } from "../src/app/api/reports/route";
import { GET as listTasks } from "../src/app/api/tasks/route";

const require = createRequire(import.meta.url);
const { workAsyncStorage } = require("next/dist/server/app-render/work-async-storage.external");
const { workUnitAsyncStorage } = require("next/dist/server/app-render/work-unit-async-storage.external");

type Row = Record<string, unknown>;

function matches(value: unknown, filter: unknown): boolean {
  if (filter === undefined) return true;
  if (typeof filter !== "object" || filter === null) return value === filter;
  if (filter instanceof Date) return value instanceof Date && +value === +filter;
  const fields = filter as Row;
  if ("in" in fields) return (fields.in as unknown[]).includes(value);
  if ("not" in fields) return !matches(value, fields.not);
  if ("lt" in fields || "lte" in fields || "gte" in fields) {
    return value instanceof Date &&
      (!fields.lt || value < (fields.lt as Date)) &&
      (!fields.lte || value <= (fields.lte as Date)) &&
      (!fields.gte || value >= (fields.gte as Date));
  }
  if (value === null || typeof value !== "object") return false;
  const row = value as Row;
  return Object.entries(fields).every(([field, condition]) => {
    if (field === "AND") return (condition as Row[]).every(part => matches(row, part));
    if (field === "OR") return (condition as Row[]).some(part => matches(row, part));
    return matches(row[field], condition);
  });
}

const person = (id: string, orgRole: OrgRole | null, reportsToId: string | null, role: UserRole = "SALES_STAFF") =>
  ({ id, name: id, email: `${id}@example.invalid`, role, orgRole, reportsToId, isActive: true, organizationId: "legacy-sivan-films" });

test("CRM lists, direct record and calendar requests, dashboard and reports use reporting-line visibility", async (t) => {
  const founder = person("founder", "FOUNDER", null, "FOUNDER_ADMIN");
  const gm = person("gm", "GENERAL_MANAGER", founder.id);
  const manager = person("manager", "MANAGER", gm.id);
  const otherManager = person("other-manager", "MANAGER", gm.id);
  const exec1 = person("exec1", "EXECUTIVE", manager.id);
  const exec2 = person("exec2", "EXECUTIVE", manager.id);
  const junior = person("junior", "ASSISTANT_EXECUTIVE", exec1.id);
  const legacy = person("legacy", null, null);
  const users = [founder, gm, manager, otherManager, exec1, exec2, junior, legacy];
  const date = new Date("2026-12-01T06:00:00Z");
  const future = new Date("2099-01-01T06:00:00Z");
  const owners = [exec1, exec2, junior, legacy];
  const sharedCompany = { id: junior.id, name: junior.id, sheetOwnerId: null, assignedStaffId: junior.id };
  const data = owners.map(({ id }) => {
    const company = { id, name: id, sheetOwnerId: null, assignedStaffId: id };
    const enquiry = { id, title: id, company, companyId: id, ownerId: id, stage: "NEW", createdAt: date, handoffs: [] };
    const lead = { id, assignedStaffId: id, companyId: null, company: null, status: "NEW", createdAt: date };
    const client = { id, company, sourceEnquiryId: id, sourceEnquiry: enquiry, convertedById: id };
    const followUpCompany = id === exec1.id ? sharedCompany : company;
    const followUp = { id, company: followUpCompany, companyId: followUpCompany.id, title: id, createdById: id, assignedToId: id, dueAt: new Date(0), status: "PENDING" };
    const appointment = {
      id, company, companyId: id, title: id, enquiry, assignedStaff: { name: id, email: "" },
      createdById: id, assignedStaffId: id, startsAt: date, endsAt: new Date(+date + 3600000),
    };
    const reminder = {
      id, title: id, userId: id, remindAt: future, status: "PENDING", minutesBefore: 10,
      followUpId: id, followUp, appointmentId: null, appointment: null,
    };
    return {
      company, enquiry, lead, client, followUp, appointment, reminder,
      contact: { id, company, activities: [] },
      quotation: { id, createdById: id, company, amount: 100, status: "DRAFT", createdAt: date },
      activity: {
        id, staffId: id, company, companyId: id, occurredAt: date, enquiry, enquiryId: id,
        clientId: null, client: null, leadId: null, lead: null,
      },
      receipt: { id, recordedById: id, company, amount: 20, receivedAt: date },
      staffTask: { id, createdById: id, assigneeId: id },
    };
  });

  function stub(target: object, property: string, value: unknown) {
    const original = Reflect.get(target, property);
    Reflect.set(target, property, value);
    t.after(() => { Reflect.set(target, property, original); });
  }

  const ownersByModel = Object.keys(data[0]) as Array<keyof (typeof data)[number]>;
  for (const model of ownersByModel) {
    const rows: Row[] = data.map(item => item[model]);
    const findMany = async ({ where }: { where: Row }) => rows.filter(row => matches(row, where));
    stub(prisma[model], "findMany", findMany);
    stub(prisma[model], "count", async (args: { where: Row }) => (await findMany(args)).length);
    stub(prisma[model], "findUnique", async ({ where }: { where: Row }) => rows.find(row => matches(row, where)) ?? null);
    stub(prisma[model], "findFirst", async ({ where }: { where: Row }) => rows.find(row => matches(row, where)) ?? null);
  }

  let deliveryChecks = 0;
  stub(systemPrisma.organization, "findUnique", async () => {
    deliveryChecks++;
    throw new Prisma.PrismaClientInitializationError("Test delivery database unavailable", "6", "P1001");
  });
  const afterResponse: Array<() => Promise<void>> = [];
  let viewer = exec1;
  stub(prisma.user, "findUnique", async () => viewer);
  stub(prisma.user, "findMany", async ({ where }: { where?: Row }) => users.filter(user => matches(user, where)));
  let followUpWrites = 0;
  stub(prisma, "$transaction", async () => { followUpWrites++; throw new Error("Unexpected write"); });

  async function call(path: string, handler: (request: Request) => Promise<Response>, init?: RequestInit): Promise<Response> {
    const token = await signSessionToken({ ...viewer, sub: viewer.id });
    return workAsyncStorage.run({ route: path, afterContext: { after: (callback: () => Promise<void>) => afterResponse.push(callback) } }, () =>
      workUnitAsyncStorage.run({ type: "request", phase: "render", cookies: {
        get: (name: string) => name === SESSION_COOKIE_NAME ? { value: token } : undefined,
      } }, () => handler(new Request(`http://localhost/api/${path}`, init))));
  }
  const routeList = [
    ["activities", "activities", listActivities],
    ["clients", "clients", listClients], ["companies", "companies", listCompanies], ["contacts", "contacts", listContacts],
    ["enquiries", "enquiries", listEnquiries], ["follow-ups?view=ALL", "followUps", listFollowUps], ["leads", "leads", listLeads],
    ["quotations", "quotations", listQuotations], ["reminders", "reminders", listReminders], ["tasks", "tasks", listTasks],
  ] as const;

  for (const [actor, expected] of [
    [exec1, ["exec1", "junior"]], [exec2, ["exec2"]], [junior, ["junior"]], [manager, ["exec1", "exec2", "junior"]],
    [otherManager, []], [gm, ["exec1", "exec2", "junior"]], [legacy, ["legacy"]],
    [founder, ["exec1", "exec2", "junior", "legacy"]],
  ] as const) {
    viewer = actor;
    for (const [path, key, handler] of routeList) {
      const response = await call(path, handler);
      assert.equal(response.status, 200, `${viewer.id}: ${path}`);
      const body = await response.json();
      assert.deepEqual(body[key].map((row: Row) => row.id), expected, `${viewer.id}: ${path}`);
      if (key === "tasks") assert.equal(body.total, expected.length);
    }
    const report = await (await call("reports?month=2026-12", reports)).json();
    assert.equal(report.salesSummary.totalLeads, expected.length);
    assert.equal(report.salesSummary.totalReceiptsAmount, expected.length * 20);
    assert.equal(report.quotationSummary.totalAmount, expected.length * 100);
    assert.equal(report.teamPerformance.some((row: { userId: string }) => row.userId === exec1.id),
      actor === exec1 || actor === manager || actor === gm || actor === founder);
    const summary = await (await call("dashboard", () => dashboard())).json();
    assert.equal(summary.stats.activeLeadsCount, expected.length);
    assert.equal(summary.dailyOps.overdueFollowUpsCount, expected.length);
  }

  viewer = junior;
  const id = { params: Promise.resolve({ id: exec1.id }) };
  const directReads = [
    ["reminders/exec1/ics", reminderCalendar],
    ["companies/exec1", companyDetail], ["clients/exec1", clientDetail],
  ] as const;
  for (const [path, handler] of directReads) {
    assert.equal((await call(path, req => handler(req, id))).status, 404);
  }
  const filtered = await call("follow-ups?view=ALL&assignedToId=exec1", listFollowUps);
  assert.deepEqual((await filtered.json()).followUps, []);
  assert.equal((await call("follow-ups/exec1", req => updateFollowUp(req, id), {
    method: "PATCH", body: JSON.stringify({ action: "COMPLETE" }),
  })).status, 404);
  assert.equal(followUpWrites, 0);

  viewer = manager;
  for (const [path, handler] of directReads) {
    assert.equal((await call(path, req => handler(req, id))).status, 200);
  }

  viewer = exec1;
  afterResponse.length = 0;
  const reminderRead = prisma.reminder.findMany.bind(prisma.reminder);
  let transientFailure = true;
  stub(prisma.reminder, "findMany", (...args: Parameters<typeof reminderRead>) => {
    if (transientFailure) {
      transientFailure = false;
      throw new Prisma.PrismaClientKnownRequestError("Test pool timeout", { code: "P2024", clientVersion: "6" });
    }
    return reminderRead(...args);
  });
  const calendarResponse = await call("reminders?calendar=true&month=2099-01", listReminders);
  assert.equal(calendarResponse.status, 200);
  assert.deepEqual(await calendarResponse.json(), { counts: { "2099-01-01": 2 } });
  assert.equal(transientFailure, false);
  assert.equal(afterResponse.length, 0);

  const listResponse = await call("reminders?date=2099-01-01", listReminders);
  assert.equal(listResponse.status, 200);
  assert.equal((await listResponse.json()).reminders.length, 2);
  assert.equal(deliveryChecks, 0);
  assert.equal(afterResponse.length, 1);
  await afterResponse[0]();
  assert.equal(deliveryChecks, 1);
});
