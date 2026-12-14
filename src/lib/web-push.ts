import * as webpush from "web-push";
import { sendFirebasePush } from "./firebase-push";
import { prisma } from "./prisma";

export function configureWebPush(): boolean {
  const publicKey = process.env.VAPID_PUBLIC_KEY || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return false;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:admin@oits.in", publicKey, privateKey);
  return true;
}

export async function sendDevicePush(sub: { id: string; endpoint: string; p256dh: string; auth: string; firebaseToken?: string | null }, payload: string, ttl = 3600, preferFirebase = false) {
  if (preferFirebase && sub.firebaseToken && await sendFirebasePush(sub.firebaseToken, payload, ttl)) return "firebase-sent" as const;
  try {
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, { TTL: ttl, timeout: 10000 });
    return "sent" as const;
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) {
      await prisma.pushSubscription.deleteMany({ where: { id: sub.id } });
      return "expired" as const;
    }
    console.error("[Push] Delivery failed", { status: status || "network" });
    return "retry" as const;
  }
}
