import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { firebaseWebConfig } from "@/lib/firebase-push";
import { handleApiError } from "@/lib/api-helpers";

const subscriptionSchema = z.object({
  endpoint: z.string().url().refine(value => {
    const url = new URL(value);
    return url.protocol === "https:" && !url.port && ["fcm.googleapis.com", "updates.push.services.mozilla.com", "push.services.mozilla.com", "web.push.apple.com", "notify.windows.com"].some(host => url.hostname === host || url.hostname.endsWith(`.${host}`));
  }, "Unsupported push service endpoint."),
  firebaseToken: z.string().min(1).max(4096).optional(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

export async function GET() {
  const { errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;

  const publicKey =
    process.env.VAPID_PUBLIC_KEY || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || null;
  return NextResponse.json({
    vapidConfigured: Boolean(publicKey && process.env.VAPID_PRIVATE_KEY),
    publicKey,
    firebase: firebaseWebConfig(),
  });
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const parsed = subscriptionSchema.parse(body);

    const sub = await prisma.pushSubscription.upsert({
      where: { endpoint: parsed.endpoint },
      update: {
        p256dh: parsed.keys.p256dh,
        auth: parsed.keys.auth,
        firebaseToken: parsed.firebaseToken ?? null,
        userId: user.id,
      },
      create: {
        endpoint: parsed.endpoint,
        p256dh: parsed.keys.p256dh,
        auth: parsed.keys.auth,
        firebaseToken: parsed.firebaseToken ?? null,
        userId: user.id,
      },
    });

    return NextResponse.json({ subscribed: Boolean(sub.id) }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: Request) {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;
  try {
    const { endpoint } = subscriptionSchema.pick({ endpoint: true }).parse(await request.json());
    await prisma.pushSubscription.deleteMany({ where: { endpoint, userId: user.id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error);
  }
}
