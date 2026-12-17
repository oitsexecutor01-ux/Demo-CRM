# OITS CRM — WhatsApp Messaging Administrator Guide

## 1. Overview
The WhatsApp Shared Inbox (`/whatsapp`) enables staff to receive and reply to customer WhatsApp messages inside OITS CRM while customers continue using their normal WhatsApp app. Every connection, conversation, message, template, and audit log is strictly scoped to its `organizationId` (tenant).

## 2. Connecting a Business Number
1. **Environment Variables (Server-Side Only)**
   - `WHATSAPP_APP_SECRET`: Meta App Secret used to verify `X-Hub-Signature-256` on `POST /api/webhooks/whatsapp`.
   - `WHATSAPP_WEBHOOK_VERIFY_TOKEN`: Token validated during Meta webhook setup (`GET /api/webhooks/whatsapp`).
   - `WHATSAPP_ACCESS_TOKEN`: System User / Cloud API access token (never exposed to browser code).
   - `WHATSAPP_API_URL`: Defaults to `https://graph.facebook.com/v20.0`.
2. **Webhook Registration**
   - Callback URL: `https://<your-domain>/api/webhooks/whatsapp`
   - Subscribe to `messages` webhook fields in the Meta App Dashboard.
3. **Registering the Number in OITS CRM**
   - Only Administrators (`FOUNDER_ADMIN` / `isOwner`) can open **WhatsApp Inbox → Connection Settings**.
   - Enter the **Provider** (`META_CLOUD`, `TWILIO`, or `SANDBOX`), **WABA / Account ID**, **Phone Number ID**, and **Display Phone**.
   - Test with a single business and test number before enabling multi-business onboarding (e.g., Meta Embedded Signup).

## 3. Messaging & Compliance Rules
- **24-Hour Customer-Service Window:** Free-form text and image/PDF replies are allowed only within 24 hours of the customer's latest inbound message. Staff replies do **not** reset this timer. Outside the 24-hour window, select an **Approved Template** from the template picker.
- **Opt-In & Opt-Out:** Inbound `STOP` / `UNSUBSCRIBE` keywords automatically mark the conversation as opted out and block further outbound sends. Staff can also record opt-in or opt-out state in the Customer Panel.
- **Unknown Senders:** Unmatched senders appear as **Unassigned** without a linked record and are **never** automatically marked as a `Client`. Staff should review and either link an existing record or create a new **Enquiry**.

## 4. Recovery, Retention & Disconnection
- **Recovery:** Outbound sends create a durable `QUEUED` outbox record with a `clientRequestId` idempotency key before calling the provider. Late or repeated status webhooks cannot downgrade a message (`READ` → `DELIVERED` → `SENT`) because `providerEventAt` and status rank guards are enforced.
- **Health Checks:** Use **Connection Settings → Check** to verify connection state and inspect `lastWebhookAt` / `lastError`.
- **Disconnection:** Administrators can click **Disconnect** in Connection Settings to stop processing inbound/outbound traffic for that number without deleting historical CRM conversations or audit logs. Click **Reconnect** to resume.
