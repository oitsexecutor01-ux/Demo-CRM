import { after } from "next/server";
import { notifyCallDevices } from "@/lib/chat-call-push";
import { callingConfig, callToken, endMediaRoom } from "@/lib/livekit-server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { ApiError, handleApiError } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";
import { withOrganization } from "@/lib/tenant-context";
import { chatMembers, requireChatAccess } from "@/lib/chat-server";
import { chatGroups, chatContacts, directChatChannel } from "@/lib/chat-access";
import { CALL_PREFIX, callEnded, parseCall, type ChatCall } from "@/lib/chat-call";
import { withRealtime } from "@/lib/realtime/publish";

const configured = () => !!callingConfig();
const inputSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start"), channel: z.string().min(1).max(300), mode: z.enum(["audio", "video"]) }),
  z.object({ action: z.enum(["join", "decline", "leave", "end", "heartbeat"]), id: z.string().startsWith(CALL_PREFIX).max(100) }),
]);
export async function GET() {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;
  try {
    return await withOrganization(user.organizationId, async () => {
      if (!configured()) return NextResponse.json({ configured: false, calls: [] });
      const members = await chatMembers(user.organizationId);
      const channels = [...chatGroups(user, members).map(group => group.id), ...chatContacts(user, members).map(person => directChatChannel(user.id, person.id))];
      const rows = await prisma.chatMessage.findMany({ where: { channel: { in: channels }, id: { startsWith: CALL_PREFIX }, createdAt: { gt: new Date(Date.now() - 24 * 3600000) } }, orderBy: { createdAt: "desc" }, take: 100 });
      return NextResponse.json({ configured: true, calls: rows.map(parseCall).filter((call): call is ChatCall => !!call && !callEnded(call)) });
    });
  } catch (error) { return handleApiError(error); }
}
async function POSTHandler(request: Request) {
  const { user, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;
  try {
    return await withOrganization(user.organizationId, async () => {
      if (!configured()) throw new ApiError("Calling needs LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET on the CRM server.", 503);
      const input = inputSchema.parse(await request.json());
      const existing = input.action !== "start" ? await prisma.chatMessage.findUnique({ where: { id: input.id } }) : null;
      const initial = existing && parseCall(existing);
      if (input.action !== "start" && !initial) throw new ApiError("Call not found.", 404);
      const channel = input.action === "start" ? input.channel : initial!.channel;
      await requireChatAccess(user, channel);
      const now = Date.now();
      const call = await prisma.$transaction(async tx => {
        // Serialize simultaneous starts/joins so one channel has one live call.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`chat-call:${channel}`}))`;
        let call: ChatCall;
        if (input.action === "start") {
          const recent = await tx.chatMessage.findMany({ where: { channel, id: { startsWith: CALL_PREFIX }, createdAt: { gt: new Date(now - 24 * 3600000) } }, orderBy: { createdAt: "desc" }, take: 30 });
          if (recent.some(row => { const call = parseCall(row); return call && !callEnded(call, now); })) throw new ApiError("A call is already in progress. Use Join call.", 409);
          call = { type: "CHAT_CALL", id: `${CALL_PREFIX}${randomUUID()}`, channel, mode: input.mode, callerId: user.id, callerName: user.name, createdAt: now, answeredAt: null, endedAt: null, reason: null, participants: { [user.id]: now }, declined: [] };
          await tx.chatMessage.create({ data: { id: call.id, channel, senderId: null, senderName: "OITS Calls", body: JSON.stringify(call) } });
        } else {
          const row = await tx.chatMessage.findUnique({ where: { id: input.id } });
          const found = row && parseCall(row);
          if (!found || callEnded(found, now)) throw new ApiError("This call has ended.", 410);
          call = found;
          if (input.action === "end") {
            if (call.callerId !== user.id) throw new ApiError("Only the caller can end the call for everyone.", 403);
            call.endedAt = now; call.reason = "ended";
          } else if (input.action === "decline") {
            call.declined = [...new Set([...call.declined, user.id])];
            if (channel.startsWith("personal:")) { call.endedAt = now; call.reason = "declined"; }
          } else if (input.action === "leave") {
            delete call.participants[user.id];
            if (!channel.startsWith("department:") || !Object.keys(call.participants).length) { call.endedAt = now; call.reason = "ended"; }
          } else if (input.action === "join") {
            call.participants[user.id] = now;
            call.declined = call.declined.filter(id => id !== user.id);
            if (user.id !== call.callerId) call.answeredAt ??= now;
          } else {
            if (!call.participants[user.id]) throw new ApiError("Join the call first.", 403);
            call.participants[user.id] = now;
          }
          await tx.chatMessage.update({ where: { id: call.id }, data: { body: JSON.stringify(call) } });
        }
        return call;
      });
      if (input.action === "start") after(() => notifyCallDevices(call).catch(error => console.warn("[Calls] Push unavailable:", error.message)));
      if (call.endedAt) await endMediaRoom(call.id).catch(error => console.warn("[Calls] Media room cleanup deferred:", error.message));
      const token = input.action === "start" || input.action === "join" ? await callToken(call.id, user) : undefined;
      return NextResponse.json({ call, token, url: token ? process.env.LIVEKIT_URL : undefined, message: { channel } });
    });
  } catch (error) { return handleApiError(error); }
}
export const POST = withRealtime("chat", POSTHandler, { deferPublish: true });
