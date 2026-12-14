import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { configureWebPush, sendDevicePush } from "@/lib/web-push";
import { handleApiError } from "@/lib/api-helpers";

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;
  try {
    if (!configureWebPush()) return NextResponse.json({ error: "Push delivery is awaiting server configuration." }, { status: 503 });
    const body = await request.json().catch(() => null);
    const endpoint = typeof body?.endpoint === "string" ? body.endpoint : "";
    const subscription = endpoint && await prisma.pushSubscription.findFirst({ where: { userId: user.id, endpoint } });
    if (!subscription) return NextResponse.json({ error: "Enable notifications on this device first." }, { status: 400 });
    const tag = `push-test-${randomUUID()}`;
    const payload = JSON.stringify({ title: "OITS CRM", body: "Device notifications are connected. Your follow-up and personal reminders will appear here.", url: "/reminders", reminderId: tag, alarm: "1" });
    const result = await sendDevicePush(subscription, payload, 3600, true);
    if (result !== "sent" && result !== "firebase-sent") return NextResponse.json({ error: "Push was not accepted. Re-enable notifications and try again." }, { status: 502 });
    return NextResponse.json({ success: true, tag, provider: result === "firebase-sent" ? "firebase" : "web-push" });
  } catch (error) { return handleApiError(error); }
}
