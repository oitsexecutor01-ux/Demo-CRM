"use client";

import { useEffect, useState } from "react";
import { BellRing } from "lucide-react";

type FirebaseConfig = { apiKey: string; appId: string; messagingSenderId: string; projectId: string };
type PushConfig = { vapidConfigured: boolean; publicKey: string | null; firebase: FirebaseConfig | null };

const endpoint = "/api/reminders/push-subscribe";
let subscriptionRevision = 0;
const pendingRegistrations = new Set<Promise<unknown>>();

async function api(url: string, method = "GET", body?: unknown) {
  const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Unable to update push notifications.");
  return data;
}

async function syncSubscription(registration: ServiceWorkerRegistration, subscription: PushSubscription, config: PushConfig, revision = subscriptionRevision) {
  let firebaseToken: string | undefined;
  if (config.firebase && config.publicKey && Notification.permission === "granted") {
    try {
      const [{ getApps, initializeApp }, { getMessaging, getToken, isSupported }] = await Promise.all([
        import("@firebase/app"),
        import("@firebase/messaging"),
      ]);
      if (await isSupported()) {
        const app = getApps().find(app => app.name === "crm-push") ?? initializeApp(config.firebase, "crm-push");
        firebaseToken = await getToken(getMessaging(app), {
          vapidKey: config.publicKey,
          serviceWorkerRegistration: registration,
        }) || undefined;
      }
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
      const registration = await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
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
        // Request directly from the user gesture (required by Safari).
        const permission = await Notification.requestPermission();
        if (permission !== "granted") throw new Error("Allow notifications in browser/site settings to enable push.");
        const config: PushConfig = await api(endpoint);
        if (!config.vapidConfigured || !config.publicKey) throw new Error("Push delivery is awaiting server configuration.");
        await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
        const registration = await navigator.serviceWorker.ready;
        const bytes = Uint8Array.from(atob(config.publicKey.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
        const subscription = await registration.pushManager.getSubscription() || await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
        const firebaseEnabled = await syncSubscription(registration, subscription, config);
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
    <p className="mt-3 text-xs text-muted-foreground">Enable separately on each device. Sound and lock-screen visibility follow your device settings.</p>
  </section>;
}
