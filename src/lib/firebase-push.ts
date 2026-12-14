import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getMessaging } from "firebase-admin/messaging";

export function firebaseWebConfig() {
  const apiKey = process.env.FIREBASE_WEB_API_KEY;
  const appId = process.env.FIREBASE_WEB_APP_ID;
  const messagingSenderId = process.env.FIREBASE_MESSAGING_SENDER_ID;
  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!apiKey || !appId || !messagingSenderId || !projectId ||
      !process.env.FIREBASE_CLIENT_EMAIL || !process.env.FIREBASE_PRIVATE_KEY) return null;
  return { apiKey, appId, messagingSenderId, projectId };
}

export async function sendFirebasePush(token: string, payload: string, ttl: number) {
  const config = firebaseWebConfig();
  if (!config) return false;

  try {
    const name = "crm-reminders";
    const app = getApps().find(app => app.name === name) ?? initializeApp({
      credential: cert({
        projectId: config.projectId,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL!,
        privateKey: process.env.FIREBASE_PRIVATE_KEY!.replace(/\\n/g, "\n"),
      }),
    }, name);
    const { title, body, url, reminderId, alarm, canCall } = JSON.parse(payload);
    await getMessaging(app).send({
      token,
      webpush: {
        headers: { TTL: String(ttl) },
        data: { title, body, url, reminderId, crmReminder: "1", ...(alarm === "1" ? { alarm } : {}), ...(canCall === "1" ? { canCall } : {}) },
      },
    });
    return true;
  } catch (error) {
    console.error("[Firebase Push] Delivery failed", { code: (error as { code?: string }).code || "unknown" });
    return false;
  }
}
