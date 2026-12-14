import { after } from "next/server";
import { chatMembers } from "./chat-server";
import { prisma } from "./prisma";
import { chatAudience } from "./realtime/audience";
import { withOrganization } from "./tenant-context";
import { configureWebPush, sendDevicePush } from "./web-push";

export function scheduleChatMessagePush(organizationId: string, message: { id: string; channel: string; senderId: string }) {
  if (!(process.env.VAPID_PUBLIC_KEY || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) || !process.env.VAPID_PRIVATE_KEY) return;

  after(() => withOrganization(organizationId, async () => {
    if (!configureWebPush()) return;
    const recipients = chatAudience(message.channel, await chatMembers(organizationId))
      .filter(id => id !== message.senderId);
    if (recipients.length === 0) return;

    const subscriptions = await prisma.pushSubscription.findMany({ where: { userId: { in: recipients } } });
    const payload = JSON.stringify({
      title: "OITS CRM",
      body: "You have a new chat message.",
      url: `/group-chat?${new URLSearchParams({ channel: message.channel })}`,
      reminderId: `chat-${message.id}`,
    });
    await Promise.allSettled(subscriptions.map(subscription => sendDevicePush(subscription, payload, 3600, true)));
  }).catch(() => console.warn("[Chat Push] Unable to deliver message notification.")));
}
