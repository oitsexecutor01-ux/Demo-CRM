self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open("oits-offline-v2").then((cache) => cache.addAll([
      "/offline.html", "/honey-glow.css", "/offline.css", "/offline.js", "/branding/oits-crm-logo.png",
    ])).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((key) => key.startsWith("oits-offline-") && key !== "oits-offline-v2")
        .map((key) => caches.delete(key))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (self.location.hostname === "localhost" || self.location.hostname === "127.0.0.1") return;
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    // Never store authenticated pages or API data. Only the generic fallback is cached.
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open("oits-offline-v2");
      const fallback = await cache.match("/offline.html");
      return fallback || Response.error();
    }));
  } else if (["/honey-glow.css", "/offline.css", "/offline.js", "/branding/oits-crm-logo.png"].includes(url.pathname)) {
    event.respondWith(caches.open("oits-offline-v2").then(async (cache) =>
      (await cache.match(url.pathname)) || fetch(request)
    ));
  }
});

self.addEventListener("push", (event) => {
  if (!event.data) return;
  let data = { title: "OITS CRM Reminder", body: "You have a scheduled reminder.", url: "/reminders" };
  try {
    const payload = event.data.json();
    data = { ...data, ...(payload.data?.crmReminder === "1" ? payload.data : payload) };
  } catch {
    data.body = event.data.text();
  }

  if (data.expiresAt && Date.now() > data.expiresAt) return;
  const alarm = data.alarm === "1" && typeof data.reminderId === "string";
  const callUrl = data.canCall === "1" && typeof data.reminderId === "string"
    ? `/reminders/${encodeURIComponent(data.reminderId)}/call`
    : null;
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/pwa/oits-crm-192.png",
      tag: data.tag || data.reminderId || "oits-crm-reminder",
      badge: "/pwa/oits-crm-192.png",
      data: { url: callUrl || data.url || "/reminders" },
      ...(callUrl ? { actions: [{ action: "call", title: "Call" }] } : {}),
      requireInteraction: true,
      ...(alarm ? { silent: false, vibrate: [300, 150, 300, 150, 450] } : {}),
    }).then(async () => {
      if (!alarm) return;
      const clients = await self.clients.matchAll({ type: "window" });
      const visible = clients.find(client => client.focused) || clients.find(client => client.visibilityState === "visible");
      visible?.postMessage({ type: "crm-reminder-alarm", id: data.reminderId });
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/reminders", self.location.origin);
  const targetUrl = target.origin === self.location.origin ? target.href : new URL("/reminders", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (clientList) => {
      for (const client of clientList) {
        if (new URL(client.url).origin === self.location.origin && "focus" in client) {
          await client.navigate(targetUrl);
          return client.focus();
        }
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});
