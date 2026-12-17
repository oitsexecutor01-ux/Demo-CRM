export const REALTIME_TOPICS = ["chat", "whatsapp", "tasks", "daily-logs", "follow-ups", "reminders", "data", "leads", "enquiries", "clients", "companies", "contacts", "campaigns", "attendance", "team", "notes", "sheets", "services", "handoffs", "activities", "receipts", "quotations", "imports"] as const;
export type RealtimeTopic = typeof REALTIME_TOPICS[number];
export type RealtimeChange = { topics: RealtimeTopic[] };
export const LIVE_CHANGE = "crm:live-change";

// Linked lists, counts and maps re-read their existing access-controlled APIs.
export const RECORD_TOPICS: RealtimeTopic[] = ["data", "leads", "enquiries", "clients", "companies", "contacts", "campaigns", "imports", "sheets", "team"];
export const WORK_TOPICS: RealtimeTopic[] = ["tasks", "daily-logs", "follow-ups", "reminders", "team"];
