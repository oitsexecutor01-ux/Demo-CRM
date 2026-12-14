import "./helpers/next-request-context";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { Prisma } from "@prisma/client";
import { prisma } from "../src/lib/prisma";
import { signSessionToken, SESSION_COOKIE_NAME } from "../src/lib/auth";
import { GET as authMe } from "../src/app/api/auth/me/route";
import { GET as dashboard } from "../src/app/api/dashboard/route";
import { handleApiError } from "../src/lib/api-helpers";

const require = createRequire(import.meta.url);
const { workAsyncStorage } = require("next/dist/server/app-render/work-async-storage.external");
const { workUnitAsyncStorage } = require("next/dist/server/app-render/work-unit-async-storage.external");

test("stale Daily Log clients return setup instructions for reads and saves", async t => {
  const originalLog = console.error;
  console.error = () => {};
  t.after(() => { console.error = originalLog; });
  for (const message of [
    'Invalid `prisma.dailyLog.create()` invocation: Unknown argument `history`. Available options are marked with ?.',
    'Unknown field `history` for include statement on model `DailyLog`. Available options are marked with ?.',
    'Invalid `prisma.dailyLog.updateMany()` invocation: Unknown argument `reviewRemark`.',
    'Unknown field `approvedAt` for select statement on model `DailyLog`.',
    'Unknown field `startedAt` for select statement on model `DailyLog`.',
  ]) {
    const response = handleApiError(new Prisma.PrismaClientValidationError(message, { clientVersion: "6.19.3" }));
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.code, "CLIENT_RESTART_REQUIRED");
    assert.match(body.error, /Daily Log/);
    assert.match(body.error, /npm run dev/);
    assert.match(body.error, /database update/);
  }
});

test("legacy Daily Log status constraints report the pending approval migration", async t => {
  const originalLog = console.error;
  console.error = () => {};
  t.after(() => { console.error = originalLog; });
  for (const error of [
    new Prisma.PrismaClientUnknownRequestError('PostgresError: new row violates check constraint "DailyLog_status_check"', { clientVersion: "6.19.3" }),
    new Prisma.PrismaClientKnownRequestError("Constraint failed", { code: "P2004", clientVersion: "6.19.3", meta: { database_error: "DailyLog_status_check" } }),
  ]) {
    const response = handleApiError(error);
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.code, "SCHEMA_UPDATE_REQUIRED");
    assert.match(body.error, /npm run dev/);
  }
});

test("stale follow-up clients give restart instructions for both save and calendar reads", async t => {
  const originalLog = console.error;
  console.error = () => {};
  t.after(() => { console.error = originalLog; });
  for (const message of [
    "Unknown argument `expectedClosingDate`. Available options are marked with ?.",
    "Unknown field `expectedClosingDate` for select statement on model `FollowUp`.",
  ]) {
    const response = handleApiError(new Prisma.PrismaClientValidationError(message, { clientVersion: "6.19.3" }));
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.code, "CLIENT_RESTART_REQUIRED");
    assert.match(body.error, /npm run dev/);
    assert.match(body.error, /database update/);
    assert.doesNotMatch(body.error, /Unknown argument|Unknown field/);
  }
});

test("auth and dashboard return JSON 503 during database outages and recover with the same session", async () => {
  const token = await signSessionToken({ sub: "test-user", name: "Test", email: "test@example.invalid", role: "SALES_STAFF" });
  const original = prisma.user.findUnique;
  const call = (handler: () => Promise<Response>, session = true) =>
    workAsyncStorage.run({ route: "/api/auth/me" }, () =>
      workUnitAsyncStorage.run({ type: "request", phase: "render", cookies: { get: (name: string) => session && name === SESSION_COOKIE_NAME ? { value: token } : undefined } }, handler));
  try {
    Reflect.set(prisma.user, "findUnique", async () => {
      throw new Prisma.PrismaClientInitializationError("Cannot connect: internal database details", "6.19.3", "P1001");
    });
    for (const handler of [authMe, dashboard]) {
      const response = await call(handler);
      assert.equal(response.status, 503);
      assert.match(response.headers.get("content-type") ?? "", /application\/json/);
      assert.deepEqual(await response.json(), { error: "Database is temporarily unavailable. Please try again shortly.", code: "DATABASE_UNAVAILABLE" });
      assert.equal((await call(handler, false)).status, 401);
    }
    Reflect.set(prisma.user, "findUnique", async () => ({ id: "test-user", name: "Test", email: "test@example.invalid", role: "SALES_STAFF", isActive: true }));
    const recovered = await call(authMe);
    assert.equal(recovered.status, 200);
    assert.equal((await recovered.json()).user.id, "test-user");
  } finally {
    prisma.user.findUnique = original;
  }
});

test("Data reports missing tables/columns as setup pending and recovers after the update", async (t) => {
  const { GET } = await import("../src/app/api/data/route");
  const token = await signSessionToken({ sub: "test-user", name: "Test", email: "test@example.invalid", role: "SALES_STAFF" });
  const originalUser = prisma.user.findUnique;
  const originalData = prisma.dataRecord.findMany;
  const originalLog = console.error;
  t.after(() => {
    prisma.user.findUnique = originalUser;
    prisma.dataRecord.findMany = originalData;
    console.error = originalLog;
  });
  console.error = () => {};
  Reflect.set(prisma.user, "findUnique", async () => ({ id: "test-user", role: "SALES_STAFF", isActive: true }));
  const call = () => workAsyncStorage.run({ route: "/api/data" }, () =>
    workUnitAsyncStorage.run({ type: "request", phase: "render", cookies: { get: (name: string) => name === SESSION_COOKIE_NAME ? { value: token } : undefined } },
      () => GET(new Request("http://localhost/api/data?search="))));
  for (const code of ["P2021", "P2022"]) {
    Reflect.set(prisma.dataRecord, "findMany", async () => {
      throw new Prisma.PrismaClientKnownRequestError("Internal missing schema details", { code, clientVersion: "6.19.3" });
    });
    const response = await call();
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.code, "SCHEMA_UPDATE_REQUIRED");
    assert.match(body.error, /Database update pending/);
    assert.equal("records" in body, false, "A failed query must not look like an empty database");
    assert.doesNotMatch(JSON.stringify(body), /Internal missing/);
  }
  Reflect.set(prisma.dataRecord, "findMany", async () => []);
  const recovered = await call();
  assert.equal(recovered.status, 200);
  assert.deepEqual(await recovered.json(), { records: [] });
});

test("folder APIs report stale Prisma clients and missing schema, then recover", async t => {
  const { GET, POST } = await import("../src/app/api/data/folders/route");
  const { dataFolders } = await import("../src/lib/data-folders");
  assert.throws(() => dataFolders({} as Parameters<typeof dataFolders>[0]), /CRM server restart/);
  const token = await signSessionToken({ sub: "folder-owner", name: "Owner", email: "owner@example.invalid", role: "SALES_STAFF" });
  const originalUser = prisma.user.findUnique;
  const originalFind = prisma.dataFolder.findMany;
  const originalCreate = prisma.dataFolder.create;
  const originalLog = console.error;
  t.after(() => {
    prisma.user.findUnique = originalUser;
    prisma.dataFolder.findMany = originalFind;
    prisma.dataFolder.create = originalCreate;
    console.error = originalLog;
  });
  console.error = () => {};
  Reflect.set(prisma.user, "findUnique", async () => ({ id: "folder-owner", role: "SALES_STAFF", isActive: true }));
  const call = (handler: (request: Request) => Promise<Response>, method = "GET") => workAsyncStorage.run({ route: "/api/data/folders" }, () =>
    workUnitAsyncStorage.run({ type: "request", phase: "render", cookies: { get: (name: string) => name === SESSION_COOKIE_NAME ? { value: token } : undefined } },
      () => handler(new Request("http://localhost/api/data/folders?own=true", { method, ...(method === "POST" ? { body: JSON.stringify({ name: "New folder" }) } : {}) }))));
  for (const code of ["P2021", "P2022"]) {
    const missing = async () => { throw new Prisma.PrismaClientKnownRequestError("Internal schema details", { code, clientVersion: "6.19.3" }); };
    Reflect.set(prisma.dataFolder, "findMany", missing);
    Reflect.set(prisma.dataFolder, "create", missing);
    for (const [handler, method] of [[GET, "GET"], [POST, "POST"]] as const) {
      const response = await call(handler, method);
      assert.equal(response.status, 503);
      assert.equal((await response.json()).code, "SCHEMA_UPDATE_REQUIRED");
    }
  }
  Reflect.set(prisma.dataFolder, "findMany", async () => []);
  const response = await call(GET);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { folders: [] });
});
