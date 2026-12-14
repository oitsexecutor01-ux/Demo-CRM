# PWA device notifications

Follow-up reminders (including their selected advance interval) and custom reminders use authenticated per-user subscriptions. Apply the additive `prisma/updates/firebase-push.sql` update before deploying this version. The local development setup applies it automatically.

## Local setup

Run `node scripts/setup-push.mjs`, then restart `npm run dev`. The script preserves a configured VAPID pair and generates missing local credentials without printing secrets. Visit Settings → Device notifications → Enable notifications → Send test notification. Repeat for every device. On iPhone/iPad, first add the app to Home Screen and open that installed app (iOS/iPadOS 16.4+). Deployment needs HTTPS; localhost also works for testing.

The app automatically runs a 30-second worker on a persistent Node server. Alternatively, run `npm run worker` under a process supervisor; it loads `.env.local`/`.env`. Keep the server running for delivery while CRM is closed. Workers claim reminders to prevent concurrent sends; transient failures retry after a minute and abandoned claims recover after two minutes. A crash after sending can cause a retry; notification tags group the same reminder. Multiple-device partial failures may also resend on already successful devices.

## Production / Vercel

Set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (a valid contact mailto: or HTTPS URL), and `CRON_SECRET` in the deployment environment using the same generated values. Keep the private key and cron secret secret. Keep keys stable; changing the key pair requires devices to disable/re-enable notifications.

Serverless timers are not a scheduler. Call `GET /api/cron/reminders` every minute using `Authorization: Bearer <CRON_SECRET>` from a reliable scheduler, or run the standalone worker on a persistent host. The endpoint works without a signed-in browser and rejects calls without the secret.

On Vercel Pro/Enterprise, merge `docs/vercel-push-cron.example.json` into the root `vercel.json` to enable minute cron. Vercel sends CRON_SECRET automatically. Do not use that configuration on Hobby: minute cron is unsupported there; use an external scheduler or persistent worker. See https://vercel.com/docs/cron-jobs/usage-and-pricing and https://vercel.com/docs/cron-jobs/manage-cron-jobs#securing-cron-jobs . No root cron configuration is installed automatically because the hosting plan is unknown.

## Firebase Cloud Messaging

1. Register a Web app in the Firebase project and enable Firebase Cloud Messaging and FCM Registration API. Set `FIREBASE_PROJECT_ID`, `FIREBASE_WEB_API_KEY`, `FIREBASE_WEB_APP_ID`, and `FIREBASE_MESSAGING_SENDER_ID` from its Web app configuration.
2. In Firebase Project Settings → Cloud Messaging → Web Push certificates, import the same key pair configured as `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` in CRM.
3. Set `FIREBASE_CLIENT_EMAIL` and `FIREBASE_PRIVATE_KEY` from a service account with permission to send FCM messages. Store these in server and worker environment settings. A private key with escaped newline characters is supported.
4. Restart or redeploy the app and reminder worker. Open CRM on each existing device to refresh registration, or enable notifications on a new device. Select **Send test notification**. The result shows which provider accepted delivery.

Personal and follow-up reminders prefer Firebase when the device has registered a Firebase token. CRM uses Web Push when Firebase is unconfigured, unavailable, or rejects a send. Both providers use the same device notification setting and reminder schedule. See the [Firebase web setup guide](https://firebase.google.com/docs/cloud-messaging/web/get-started).

## Verification

1. Sign in on a supported device and enable notifications from Settings or Reminders. Accept the system permission prompt.
2. Send test notification. This sends through the push service rather than creating a local browser notification; the API reports provider acceptance, not proof of device display.
3. Create a personal reminder for a few minutes ahead. Close CRM and lock the phone. With the worker/scheduler running, check notification delivery and tap it to open Reminders.
4. Repeat for a follow-up assigned to a different staff account. Only the reminder owner's subscribed devices should receive it. Tap to open Follow-ups.
5. Disable on one device and verify other devices still receive notifications. Signing out disconnects the current device. Signing in as a different account requires enabling again.

Device delivery depends on connectivity, browser support, notification permissions, Focus/battery settings and OS policies. Reminders request an audible system notification and vibration on supported devices. While CRM is visible, tap or press a key after enabling notifications to allow the repeating reminder chime. When CRM is closed, sound follows the device’s notification settings. New direct and department chat messages also notify eligible recipients on their subscribed devices. The notification keeps message contents off the lock screen.
