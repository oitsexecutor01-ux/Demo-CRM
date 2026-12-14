import "./helpers/next-request-context";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { jwtVerify } from "jose";
import { CALL_PREFIX, callEnded, callLabel, parseCall, type ChatCall } from "../src/lib/chat-call";
import { callToken, callingConfig, callRoomName } from "../src/lib/livekit-server";
import { prisma } from "../src/lib/prisma";
import { currentTenantContext } from "../src/lib/tenant-context";
import { GET, POST } from "../src/app/api/chat/calls/route";
import { signSessionToken, SESSION_COOKIE_NAME } from "../src/lib/auth";

function sample(): ChatCall {
  return { type: "CHAT_CALL", id: `${CALL_PREFIX}test`, channel: "department:MARKETING", mode: "audio", callerId: "exec1", callerName: "Executive", createdAt: 1000, answeredAt: null, endedAt: null, reason: null, participants: { exec1: 1000 }, declined: [] };
}
test("Call lifecycle expires ringing and abandoned calls, and cannot be spoofed by typed messages", () => {
  const call = sample();
  assert(!callEnded(call, 35000));
  assert(callEnded(call, 37000));
  call.answeredAt = 5000;
  assert(!callEnded(call, 40000));
  assert(callEnded(call, 62000));
  call.endedAt = 15000;
  assert(callLabel(call).includes("10 seconds"));
  const message = { id: call.id, senderId: null, body: JSON.stringify(call) };
  assert(parseCall(message));
  assert.equal(parseCall({ ...message, senderId: "staff" }), null);
  assert.equal(parseCall({ ...message, id: "ordinary-id" }), null);
  assert.equal(parseCall({ ...message, body: "invalid" }), null);
});

test("Call APIs enforce membership, room grants, concurrent starts, owner-only ending and timeout", async t => {
  const require = createRequire(import.meta.url);
  const { workAsyncStorage } = require("next/dist/server/app-render/work-async-storage.external");
  const { workUnitAsyncStorage } = require("next/dist/server/app-render/work-unit-async-storage.external");
  const savedEnv = { ...process.env };
  process.env.LIVEKIT_URL = "wss://example.livekit.cloud";
  process.env.LIVEKIT_API_KEY = "test-key";
  process.env.LIVEKIT_API_SECRET = "test-secret-for-signing-123456789";
  delete process.env.VAPID_PRIVATE_KEY;
  delete process.env.REALTIME_PUBLISH_URL;
  t.after(() => { process.env = savedEnv; });
  const members = [
    { id: "exec1", name: "Executive 1", role: "SALES_STAFF" as const, orgRole: "EXECUTIVE" as const, department: "MARKETING" as const, reportsToId: null, isActive: true },
    { id: "exec2", name: "Executive 2", role: "SALES_STAFF" as const, orgRole: "EXECUTIVE" as const, department: "MARKETING" as const, reportsToId: null, isActive: true },
    { id: "accounts", name: "Accounts", role: "SALES_STAFF" as const, orgRole: "EXECUTIVE" as const, department: "ACCOUNTS" as const, reportsToId: null, isActive: true },
  ];
  const organizationId = "legacy-sivan-films";
  let actor = members[0], signedIn = true;
  const messages = new Map<string, { id: string; channel: string; senderId: null; senderName: string; body: string }>();
  const stub = (target: object, key: string, value: unknown) => {
    const original = Reflect.get(target, key); Reflect.set(target, key, value);
    t.after(() => Reflect.set(target, key, original));
  };
  stub(prisma.user, "findUnique", async () => ({ ...actor, organizationId }));
  stub(prisma.user, "findMany", async () => members.map(member => ({ ...member, organizationId })));
  stub(prisma, "$transaction", async (fn: (tx: typeof prisma) => unknown) => {
    assert.equal(currentTenantContext()?.organizationId, organizationId);
    return fn(prisma);
  });
  stub(prisma, "$executeRaw", async () => 1);
  stub(prisma.chatMessage, "findUnique", async ({ where }: { where: { id: string } }) => messages.get(where.id) || null);
  stub(prisma.chatMessage, "findMany", async ({ where }: { where: { channel: string | { in: string[] } } }) => [...messages.values()].filter(message => typeof where.channel === "string" ? message.channel === where.channel : where.channel.in.includes(message.channel)));
  stub(prisma.chatMessage, "create", async ({ data }: { data: typeof messages extends Map<string, infer V> ? V : never }) => { messages.set(data.id, data); return data; });
  stub(prisma.chatMessage, "update", async ({ where, data }: { where: { id: string }; data: { body: string } }) => { const row = { ...messages.get(where.id)!, ...data }; messages.set(where.id, row); return row; });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("{}", { status: 200 });
  t.after(() => { globalThis.fetch = originalFetch; });
  async function call(body?: object) {
    const token = await signSessionToken({ sub: actor.id, name: actor.name, role: actor.role, email: "test@example.invalid" });
    return workAsyncStorage.run({ route: "/api/chat/calls", afterContext: { after: () => {} } }, () => workUnitAsyncStorage.run({ type: "request", phase: "render", cookies: {
      get: (name: string) => signedIn && name === SESSION_COOKIE_NAME ? { value: token } : undefined,
    } }, () => body ? POST(new Request("http://localhost/api/chat/calls", { method: "POST", body: JSON.stringify(body) })) : GET()));
  }
  assert.equal((await call({ action: "start", channel: "department:ACCOUNTS", mode: "audio" })).status, 404);
  const started = await call({ action: "start", channel: "department:MARKETING", mode: "video" });
  assert.equal(started.status, 200);
  const data = await started.json();
  const callId = data.call.id;
  const { payload } = await jwtVerify(data.token, new TextEncoder().encode(process.env.LIVEKIT_API_SECRET), { issuer: "test-key" });
  assert.equal(payload.sub, "exec1");
  assert.deepEqual(payload.video, { roomJoin: true, room: callRoomName(callId), canPublish: true, canSubscribe: true, canPublishData: false });
  assert(Number(payload.exp) - Number(payload.iat) <= 120);
  assert.equal((await call({ action: "start", channel: "department:MARKETING", mode: "audio" })).status, 409);
  actor = members[2];
  assert.equal((await call({ action: "join", id: callId })).status, 404);
  assert.equal((await (await call()).json()).calls.length, 0);
  actor = members[1];
  assert.equal((await call({ action: "heartbeat", id: callId })).status, 403);
  assert.equal((await call({ action: "join", id: callId })).status, 200);
  assert.equal((await call({ action: "end", id: callId })).status, 403);
  assert.equal((await call({ action: "leave", id: callId })).status, 200);
  assert.equal((await (await call()).json()).calls.length, 1, "Group continues after another member leaves");
  actor = members[0];
  assert.equal((await call({ action: "end", id: callId })).status, 200);
  assert.equal((await call({ action: "join", id: callId })).status, 410);
  assert.equal((await (await call()).json()).calls.length, 0);
  const personal = await (await call({ action: "start", channel: "personal:exec1:exec2", mode: "audio" })).json();
  actor = members[1];
  assert.equal((await call({ action: "decline", id: personal.call.id })).status, 200);
  assert.equal((await call({ action: "join", id: personal.call.id })).status, 410, "Declining a personal call stops it for the caller");
  actor = members[0];
  const cancelled = await (await call({ action: "start", channel: "personal:exec1:exec2", mode: "video" })).json();
  assert.equal((await call({ action: "end", id: cancelled.call.id })).status, 200);
  assert.equal((await call({ action: "join", id: cancelled.call.id })).status, 410);
  signedIn = false;
  assert.equal((await call()).status, 401);
  signedIn = true;
  delete process.env.LIVEKIT_URL;
  assert.equal(callingConfig(), null);
  assert.equal((await call({ action: "start", channel: "department:MARKETING", mode: "audio" })).status, 503);
  assert.equal((await (await call()).json()).configured, false);
  await assert.rejects(() => callToken(callId, actor));
});
