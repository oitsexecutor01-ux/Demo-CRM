import { after } from "next/server";
import { prisma } from "../prisma";
import { getSession } from "../auth";
import { realtimeAudience, chatAudience, responseOwners } from "./audience";
import { chatDepartment } from "../chat-access";
import { reportingBranchIds } from "../organization";
import type { RealtimeTopic } from "./topics";

export async function publishRealtime(topics: RealtimeTopic[], userIds: string[]) {
  const url = process.env.REALTIME_PUBLISH_URL;
  const secret = process.env.REALTIME_SECRET;
  if (!url || !secret || !userIds.length) return;
  // Only invalidation topics and recipient IDs cross this server boundary.
  // No record content, messages or private details are sent over sockets.
  const response = await fetch(new URL("/publish", url), { method: "POST", signal: AbortSignal.timeout(2000),
    headers: { authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    body: JSON.stringify({ topics: [...new Set(topics)], userIds: [...new Set(userIds)] }),
  });
  if (!response.ok) throw new Error(`Realtime relay rejected event (${response.status}).`);
}

export async function notifyRealtimeOwners(topic: RealtimeTopic, ownerIds: string[]) {
  if (!process.env.REALTIME_PUBLISH_URL) return;
  const members = await prisma.user.findMany({ select: { id: true, organizationId: true, name: true, roleTitle: true, departmentName: true, isOwner: true, role: true, orgRole: true, reportsToId: true, department: true, isActive: true } });
  await publishRealtime([topic], realtimeAudience(ownerIds, members));
}

// Route wrappers publish only after a successful, committed mutation. Failure of
// the optional relay never changes the response of an already saved mutation.
export function withRealtime<Args extends unknown[]>(topic: RealtimeTopic, handler: (...args: Args) => Promise<Response>, options?: { deferPublish?: boolean }) {
  return async (...args: Args): Promise<Response> => {
    if (!process.env.REALTIME_PUBLISH_URL || !process.env.REALTIME_SECRET) return handler(...args);
    const request = args[0] instanceof Request ? args[0] : undefined;
    let oldOwners: string[] = [];
    let assignedToId: string | undefined;
    if (request && new URL(request.url).pathname.startsWith("/api/workflow/work") && request.method !== "DELETE") {
      const input = await request.clone().json().catch(() => null);
      if (typeof input?.assignedToId === "string") assignedToId = input.assignedToId;
    }
    // Capture ownership before reassignment/deletion so the previous staff list
    // also loses the record promptly. Queries are internal and never returned.
    if (request && ["POST", "PATCH", "PUT", "DELETE"].includes(request.method)) {
      try { oldOwners = await previousOwners(new URL(request.url).pathname); } catch { /* APIs still enforce their own access. */ }
    }
    const response = await handler(...args);
    if (!response.ok) return response;
    if (request && new URL(request.url).pathname === "/api/data/bulk-import" && response.status !== 201) return response;
    // Clone before the response stream is consumed by Next.js.
    const eventResponse = response.clone();
    const publish = async () => {
      try {
        const session = await getSession();
        if (!session) return;
        const data = await eventResponse.json().catch(() => null);
        const members = await prisma.user.findMany({ select: { id: true, organizationId: true, name: true, roleTitle: true, departmentName: true, isOwner: true, role: true, orgRole: true, reportsToId: true, department: true, isActive: true } });
        const owners = [...responseOwners(data), ...oldOwners, session.sub, ...(assignedToId ? [assignedToId] : [])];
        if (request?.method === "DELETE" && new URL(request.url).pathname.split("/").filter(Boolean).length === 2) owners.push(...reportingBranchIds(session.sub, members));
        let audience = topic === "notes" ? [session.sub] : realtimeAudience(owners, members);
        if (topic === "chat") {
          // A read receipt only changes the current member's unread counter.
          const channel = data?.message?.channel;
          audience = typeof channel === "string" ? chatAudience(channel, members) : [session.sub];
        }
        if (["team", "services"].includes(topic)) audience = members.filter(member => member.isActive).map(member => member.id);
        await publishRealtime(topic === "follow-ups" ? [topic, "reminders"] : [topic], audience);
        if (topic === "follow-ups") {
          const departments = new Set(members.filter(member => owners.includes(member.id)).map(member => chatDepartment(member, members)).filter(Boolean));
          const chatViewers = [...departments].flatMap(department => chatAudience(`department:${department}`, members));
          await publishRealtime(["chat"], chatViewers);
        }
      } catch (error) { console.warn("[Realtime] Saved change; live refresh deferred to reconnect/poll.", error instanceof Error ? error.message : "Relay unavailable"); }
    };
    if (options?.deferPublish) after(publish);
    else await publish();
    return response;
  };
}

async function previousOwners(path: string): Promise<string[]> {
  const parts = path.split("/").filter(Boolean);
  let [, resource, id] = parts;
  if (resource === "workflow" && parts[2] === "work") { resource = parts[3] === "followUp" ? "follow-ups" : "tasks"; id = parts[4]; }
  if (!id) return [];
  const query = { where: { id } };
  let row: unknown;
  switch (resource) {
    case "tasks": row = await prisma.staffTask.findUnique(query); break;
    case "daily-logs": row = await prisma.dailyLog.findUnique(query); break;
    case "follow-ups": row = await prisma.followUp.findUnique(query); break;
    case "reminders": row = await prisma.reminder.findUnique(query); break;
    case "data": row = await prisma.dataRecord.findUnique(query); break;
    case "leads": row = await prisma.lead.findUnique(query); break;
    case "enquiries": row = await prisma.enquiry.findUnique(query); break;
    case "clients": row = await prisma.client.findUnique(query); break;
    case "companies": row = await prisma.company.findUnique(query); break;
    case "campaigns": row = await prisma.campaign.findUnique(query); break;
  }
  return [...responseOwners(row)];
}
