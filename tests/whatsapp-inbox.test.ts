import "./helpers/next-request-context";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { test } from "node:test";
import { GET as webhookGET, POST as webhookPOST } from "../src/app/api/webhooks/whatsapp/route";
import { POST as sendMessagePOST } from "../src/app/api/whatsapp/conversations/[id]/messages/route";
import {
  isOptInKeyword,
  isOptOutKeyword,
  isWithinCustomerServiceWindow,
  shouldApplyStatusUpdate,
} from "../src/lib/whatsapp";
import { prisma } from "../src/lib/prisma";
import { signSessionToken, SESSION_COOKIE_NAME } from "../src/lib/auth";

test("24-hour customer-service window opens on inbound message and closes after 24 hours", () => {
  const now = new Date("2026-12-16T10:00:00.000Z");
  const within23h = new Date("2026-12-15T11:00:00.000Z");
  const expired25h = new Date("2026-12-15T09:00:00.000Z");

  assert.equal(isWithinCustomerServiceWindow(within23h, now), true);
  assert.equal(isWithinCustomerServiceWindow(expired25h, now), false);
  assert.equal(isWithinCustomerServiceWindow(null, now), false);
});

test("Status progression guard prevents late or out-of-order webhooks from downgrading messages", () => {
  const t1 = new Date("2026-12-16T10:00:00.000Z");
  const t2 = new Date("2026-12-16T10:01:00.000Z");

  assert.equal(shouldApplyStatusUpdate("QUEUED", "SENT", null, t1), true);
  assert.equal(shouldApplyStatusUpdate("SENT", "DELIVERED", t1, t2), true);
  assert.equal(shouldApplyStatusUpdate("DELIVERED", "READ", t1, t2), true);

  // Out-of-order / late downgrades must be rejected
  assert.equal(shouldApplyStatusUpdate("READ", "DELIVERED", t2, t2), false);
  assert.equal(shouldApplyStatusUpdate("DELIVERED", "SENT", t2, t2), false);
  assert.equal(shouldApplyStatusUpdate("READ", "FAILED", t2, t2), false);
  assert.equal(shouldApplyStatusUpdate("SENT", "DELIVERED", t2, t1), false);
});

test("Opt-out and opt-in keyword helpers detect standard WhatsApp compliance keywords", () => {
  assert.equal(isOptOutKeyword("STOP"), true);
  assert.equal(isOptOutKeyword(" unsubscribe "), true);
  assert.equal(isOptOutKeyword("Hello there"), false);
  assert.equal(isOptInKeyword("START"), true);
});

test("Webhook GET verifies hub.verify_token and POST rejects invalid signatures", async (t) => {
  const prevVerify = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
  const prevSecret = process.env.WHATSAPP_APP_SECRET;
  process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = "verify-secret-123";
  process.env.WHATSAPP_APP_SECRET = "app-secret-456";
  t.after(() => {
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = prevVerify;
    process.env.WHATSAPP_APP_SECRET = prevSecret;
  });

  const okReq = new Request(
    "http://localhost/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=verify-secret-123&hub.challenge=ch_999",
  );
  const okRes = await webhookGET(okReq);
  assert.equal(okRes.status, 200);
  assert.equal(await okRes.text(), "ch_999");

  const badReq = new Request(
    "http://localhost/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=ch_999",
  );
  const badRes = await webhookGET(badReq);
  assert.equal(badRes.status, 403);

  const body = JSON.stringify({ entry: [] });
  const invalidSigReq = new Request("http://localhost/api/webhooks/whatsapp", {
    method: "POST",
    headers: { "x-hub-signature-256": "sha256=deadbeef" },
    body,
  });
  const invalidSigRes = await webhookPOST(invalidSigReq);
  assert.equal(invalidSigRes.status, 401);

  const validSig = crypto.createHmac("sha256", "app-secret-456").update(body).digest("hex");
  const validSigReq = new Request("http://localhost/api/webhooks/whatsapp", {
    method: "POST",
    headers: { "x-hub-signature-256": `sha256=${validSig}` },
    body,
  });
  const validSigRes = await webhookPOST(validSigReq);
  assert.equal(validSigRes.status, 200);
});

test("Outbound messaging enforces idempotency, opt-out, and 24-hour window rules", async (t) => {
  const stub = (target: object, key: string, value: unknown) => {
    const original = Reflect.get(target, key);
    Reflect.set(target, key, value);
    t.after(() => Reflect.set(target, key, original));
  };

  const require = createRequire(import.meta.url);
  const { workAsyncStorage } = require("next/dist/server/app-render/work-async-storage.external");
  const { workUnitAsyncStorage } = require("next/dist/server/app-render/work-unit-async-storage.external");

  const token = await signSessionToken({
    sub: "staff-1",
    name: "Staff One",
    email: "staff1@example.com",
    role: "SALES_STAFF",
  });

  stub(prisma.user, "findUnique", async () => ({
    id: "staff-1",
    name: "Staff One",
    email: "staff1@example.com",
    role: "SALES_STAFF",
    orgRole: "EXECUTIVE",
    isOwner: false,
    isActive: true,
    organizationId: "org-a",
    permissions: ["integrations:read", "integrations:write"],
    organization: { isSuspended: false },
  }));

  const runPost = (payload: Record<string, unknown>) =>
    workAsyncStorage.run(
      { route: "/api/whatsapp/conversations/[id]/messages", page: "/api/whatsapp/conversations/[id]/messages" },
      () =>
        workUnitAsyncStorage.run(
          { type: "request", phase: "render", headers: new Headers({ cookie: `${SESSION_COOKIE_NAME}=${token}` }), cookies: { get: (n: string) => (n === SESSION_COOKIE_NAME ? { name: n, value: token } : undefined) } },
          () =>
            sendMessagePOST(
              new Request("http://localhost/api/whatsapp/conversations/conv-1/messages", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
              }),
              { params: Promise.resolve({ id: "conv-1" }) },
            ),
        ),
    );

  // 1. Idempotency hit returns existing message without creating a duplicate
  stub(prisma.whatsAppConversation, "findUnique", async () => ({
    id: "conv-1",
    organizationId: "org-a",
    phone: "9876543210",
    optedOut: false,
    lastCustomerMessageAt: new Date(),
    connection: { id: "conn-1", provider: "SANDBOX", phoneNumberId: "p-1", connectionState: "CONNECTED" },
  }));
  stub(prisma.whatsAppMessage, "findFirst", async () => ({
    id: "msg-existing",
    clientRequestId: "req-dup-1",
    body: "Already sent",
    status: "SENT",
  }));

  const dupRes = await runPost({ body: "Already sent", messageType: "TEXT", clientRequestId: "req-dup-1" });
  assert.equal(dupRes.status, 200);
  const dupJson = await dupRes.json();
  assert.equal(dupJson.deduplicated, true);

  // 2. Opted-out recipient is blocked with 403
  stub(prisma.whatsAppMessage, "findFirst", async () => null);
  stub(prisma.whatsAppConversation, "findUnique", async () => ({
    id: "conv-1",
    organizationId: "org-a",
    phone: "9876543210",
    optedOut: true,
    lastCustomerMessageAt: new Date(),
    connection: { id: "conn-1", provider: "SANDBOX", phoneNumberId: "p-1", connectionState: "CONNECTED" },
  }));

  const optOutRes = await runPost({ body: "Hello", messageType: "TEXT", clientRequestId: "req-opt-1" });
  assert.equal(optOutRes.status, 403);

  // 3. Closed 24-hour window rejects free-form text with 422
  stub(prisma.whatsAppMessage, "findFirst", async () => null);
  stub(prisma.whatsAppConversation, "findUnique", async () => ({
    id: "conv-1",
    organizationId: "org-a",
    phone: "9876543210",
    optedOut: false,
    lastCustomerMessageAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
    connection: { id: "conn-1", provider: "SANDBOX", phoneNumberId: "p-1", connectionState: "CONNECTED" },
  }));

  const closedWinRes = await runPost({ body: "Free form reply", messageType: "TEXT", clientRequestId: "req-win-1" });
  assert.equal(closedWinRes.status, 422);
});
