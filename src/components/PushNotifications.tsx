"use client";

import { useEffect, useState } from "react";
import { BellRing } from "lucide-react";
import { playAlarmChime, prepareAlarmAudio } from "@/lib/alarm";

type FirebaseConfig = { apiKey: string; appId: string; messagingSenderId: string; projectId: string };
type PushConfig = { vapidConfigured: boolean; publicKey: string | null; firebase: FirebaseConfig | null };

const endpoint = "/api/reminders/push-subscribe";
let subscriptionRevision = 0;
const pendingRegistrations = new Set<Promise<unknown>>();

async function withTimeout<T>(task: Promise<T>, ms: number, message: string, onTimeout?: () => void): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([task, new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error(message));
        onTimeout?.();
      }, ms);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

async function api(url: string, method = "GET", body?: unknown) {
  const controller = new AbortController();
  const request = async () => {
    const response = await fetch(url, {
      method,
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Unable to update push notifications.");
    return data;
  };
  const testing = url === "/api/reminders/push-test";
  return withTimeout(request(), testing ? 15000 : 8000, testing
    ? "The test request took too long. Check the notification panel before retrying."
    : "CRM took too long to respond. Check your connection, then try again.", () => controller.abort());
}

async function syncSubscription(registration: ServiceWorkerRegistration, subscription: PushSubscription, config: PushConfig, revision = subscriptionRevision) {
  let firebaseToken: string | undefined;
  if (config.firebase && config.publicKey && Notification.permission === "granted") {
    async function registerWithFirebase(vapidKey: string, firebase: FirebaseConfig) {
      const [{ getApps, initializeApp }, { getMessaging, getToken, isSupported }] = await Promise.all([
        import("@firebase/app"),
        import("@firebase/messaging"),
      ]);
      if (await isSupported()) {
        const app = getApps().find(app => app.name === "crm-push") ?? initializeApp(firebase, "crm-push");
        return await getToken(getMessaging(app), {
          vapidKey,
          serviceWorkerRegistration: registration,
        }) || undefined;
      }
    }
    try {
      firebaseToken = await withTimeout(registerWithFirebase(config.publicKey, config.firebase), 5000, "Firebase registration timed out");
    } catch (error) {
      const code = (error as { code?: string }).code;
      console.warn("[Firebase Push] Device registration failed", code || (error instanceof Error ? error.message : "unknown"));
    }
  }
  if (revision !== subscriptionRevision) throw new Error("Device notifications were disconnected.");
  const registrationRequest = api(endpoint, "POST", { ...subscription.toJSON(), firebaseToken });
  pendingRegistrations.add(registrationRequest);
  try {
    await registrationRequest;
    return Boolean(firebaseToken);
  } finally {
    pendingRegistrations.delete(registrationRequest);
  }
}

// Existing opt-in follows the authenticated account on a shared browser.
export function SyncDevicePush({ userId }: { userId?: string }) {
  useEffect(() => {
    if (!userId || !("serviceWorker" in navigator) || !("PushManager" in window)) return;
    async function sync() {
      const revision = subscriptionRevision;
      const registration = await navigator.serviceWorker.getRegistration("/");
      const subscription = await registration?.pushManager.getSubscription();
      if (registration && subscription) await syncSubscription(registration, subscription, await api(endpoint), revision);
    }
    void sync().catch(() => {});
  }, [userId]);
  useEffect(() => {
    if (!userId || !("serviceWorker" in navigator) || !("Notification" in window)) return;
    let lastAlarmId: string | undefined;
    const unlock = () => { if (Notification.permission === "granted") void prepareAlarmAudio(); };
    const onAlarm = (event: MessageEvent) => {
      if (event.data?.type !== "crm-reminder-alarm" || typeof event.data.id !== "string") return;
      if (event.data.id !== lastAlarmId && playAlarmChime()) lastAlarmId = event.data.id;
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    navigator.serviceWorker.addEventListener("message", onAlarm);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      navigator.serviceWorker.removeEventListener("message", onAlarm);
    };
  }, [userId]);
  return null;
}

export async function detachDevicePush() {
  if (!("serviceWorker" in navigator)) return;
  subscriptionRevision += 1;
  await Promise.allSettled(pendingRegistrations);
  const registration = await navigator.serviceWorker.getRegistration("/");
  const subscription = await registration?.pushManager?.getSubscription();
  if (!subscription) return;
  // Remove the server association before signing out on shared devices.
  const response = await fetch(endpoint, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: subscription.endpoint }) });
  if (!response.ok && response.status !== 401) throw new Error("Unable to disconnect device notifications.");
  await subscription.unsubscribe();
}

export function PushNotifications() {
  const [message, setMessage] = useState("Checking this device…");
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [supported, setSupported] = useState(false);

  useEffect(() => {
    let active = true;
    async function check() {
      const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      if (ios && !window.matchMedia("(display-mode: standalone)").matches && !(navigator as Navigator & { standalone?: boolean }).standalone) {
        if (active) setMessage("On iPhone/iPad, add CRM to your Home Screen, open the installed app, then enable notifications.");
        return;
      }
      if (!window.isSecureContext || !("Notification" in window) || !("PushManager" in window) || !("serviceWorker" in navigator)) {
        if (active) setMessage("Use a supported browser over HTTPS to receive device notifications.");
        return;
      }
      if (active) setSupported(true);
      const registration = await withTimeout(navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }), 8000, "The notification service could not start. Refresh CRM and try again.");
      const subscription = await registration.pushManager.getSubscription();
      const config = await api(endpoint);
      if (!active) return;
      setEnabled(Boolean(subscription));
      setMessage(!config.vapidConfigured ? "Push delivery is awaiting server configuration." : subscription ? "Notifications enabled on this device." : Notification.permission === "denied" ? "Notifications blocked. Allow notifications in your browser/site settings, then try again." : "Enable follow-up and personal reminder notifications on this device, even when CRM is closed.");
    }
    void check().catch(error => { if (active) setMessage(error.message); });
    return () => { active = false; };
  }, []);

  async function run(action: "enable" | "disable" | "test") {
    setBusy(true);
    try {
      if (action === "disable") {
        await detachDevicePush();
        setEnabled(false);
        setMessage("Notifications disabled on this device.");
      } else if (action === "test") {
        if (Notification.permission !== "granted") {
          throw new Error("Allow notifications in this browser’s site settings, then try again.");
        }
        const revision = subscriptionRevision;
        const registration = await navigator.serviceWorker.getRegistration("/");
        const subscription = await registration?.pushManager.getSubscription();
        if (!registration || !subscription) throw new Error("Enable notifications on this device first.");
        setMessage("Refreshing this device’s notification registration…");
        const config: PushConfig = await api(endpoint);
        const firebaseEnabled = await syncSubscription(registration, subscription, config, revision);
        setMessage("Sending a test notification…");
        const result = await api("/api/reminders/push-test", "POST", { endpoint: subscription.endpoint });
        const provider = result.provider === "firebase" ? "Firebase" : "Web Push";
        for (let attempt = 0; attempt < 8; attempt += 1) {
          if ((await registration.getNotifications({ tag: result.tag })).length) {
            setMessage(`Test received on this device via ${provider}. If no banner appeared, check your system notification settings.`);
            return;
          }
          await new Promise(resolve => setTimeout(resolve, 750));
        }
        const firebaseStatus = config.firebase && !firebaseEnabled ? " Firebase registration did not complete." : "";
        setMessage(`${provider} accepted the test. This browser hasn’t confirmed receipt yet.${firebaseStatus}`);
      } else {
        const revision = subscriptionRevision;
        setMessage("Waiting for browser notification permission…");
        // Request directly from the user gesture (required by Safari).
        const permission = await withTimeout(Notification.requestPermission(), 20000, "Open this site’s browser permissions, allow notifications, then try again.");
        if (permission !== "granted") throw new Error("Allow notifications in browser/site settings to enable push.");
        const config: PushConfig = await api(endpoint);
        if (!config.vapidConfigured || !config.publicKey) throw new Error("Push delivery is awaiting server configuration.");
        setMessage("Starting the browser notification service…");
        const startWorker = async () => {
          await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
          return navigator.serviceWorker.ready;
        };
        const registration = await withTimeout(startWorker(), 8000, "The notification service could not start. Refresh CRM and try again.");
        const bytes = Uint8Array.from(atob(config.publicKey.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
        setMessage("Connecting this device to push notifications…");
        const subscribe = async () => await registration.pushManager.getSubscription()
          || await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
        const subscription = await withTimeout(subscribe(), 8000, "The browser push service took too long to respond. Check your connection, then try again.");
        const firebaseEnabled = await syncSubscription(registration, subscription, config, revision);
        setEnabled(true);
        setMessage(`Notifications enabled on this device via ${firebaseEnabled ? "Firebase" : "Web Push"}. Send a test to check delivery.`);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to update notifications. Try again.");
    } finally { setBusy(false); }
  }

  return <section className="rounded-3xl border border-border bg-card p-5 text-card-foreground sm:p-8">
    <h2 className="flex items-center gap-2 text-lg font-semibold"><BellRing className="h-5 w-5" /> Device notifications</h2>
    <p role="status" aria-live="polite" className="mt-2 text-sm text-muted-foreground">{message}</p>
    {supported && <div className="mt-4 flex flex-wrap gap-3">
      <button disabled={busy} onClick={() => void run(enabled ? "disable" : "enable")} className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">{busy ? "Please wait…" : enabled ? "Disable on this device" : "Enable notifications"}</button>
      {enabled && <button disabled={busy} onClick={() => void run("test")} className="rounded-xl border border-border px-4 py-2 text-sm disabled:opacity-50">Send test notification</button>}
    </div>}
    <p className="mt-3 text-xs text-muted-foreground">Enable separately on each device. CRM plays a reminder chime while the page is open and browser audio is enabled. Background sound follows your device settings.</p>
  </section>;
}
