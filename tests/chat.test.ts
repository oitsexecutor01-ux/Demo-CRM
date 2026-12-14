import "./helpers/next-request-context";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { canAccessChat, chatContacts, chatDepartment, chatGroups, directChatChannel, type ChatMember } from "../src/lib/chat-access";
import { prisma } from "../src/lib/prisma";
import { signSessionToken, SESSION_COOKIE_NAME } from "../src/lib/auth";
import { GET as directoryGET } from "../src/app/api/chat/route";
import { GET, POST } from "../src/app/api/chat/messages/route";
import { POST as markRead } from "../src/app/api/chat/read/route";

const members: ChatMember[] = [
  { id: "founder", name: "Founder", role: "FOUNDER_ADMIN", orgRole: "FOUNDER", department: null, reportsToId: null, isActive: true },
  { id: "manager", name: "Manager", role: "SALES_MANAGER", orgRole: "MANAGER", department: "MARKETING", reportsToId: "founder", isActive: true },
  { id: "exec", name: "Executive", role: "SALES_STAFF", orgRole: "EXECUTIVE", department: "MARKETING", reportsToId: "manager", isActive: true },
  { id: "junior", name: "Junior", role: "SALES_STAFF", orgRole: "TEAM_MEMBER", department: null, reportsToId: "exec", isActive: true },
  { id: "accounts", name: "Accountant", role: "DELIVERY_STAFF", orgRole: "MANAGER", department: "ACCOUNTS", reportsToId: "founder", isActive: true },
  { id: "inactive", name: "Inactive", role: "SALES_STAFF", orgRole: "TEAM_MEMBER", department: "MARKETING", reportsToId: "exec", isActive: false },
];

test("Department groups automatically include the Founder and all reporting levels", () => {
  const founderGroups = chatGroups(members[0], members);
  assert.equal(founderGroups.length, 4);
  assert(founderGroups.every(group => group.members.some(member => member.id === "founder")));
  const groups = chatGroups(members[2], members);
  assert.deepEqual(groups.map(group => group.id), ["department:MARKETING"]);
  assert.deepEqual(groups[0].members.map(member => member.id), ["founder", "manager", "exec", "junior"]);
  assert.deepEqual(groups[0].members.map(member => member.level), [1, 4, 5, 7]);
  assert.equal(chatDepartment(members[3], members), "MARKETING", "Unassigned staff inherit their reporting department");
  assert.deepEqual(chatContacts(members[2], members).map(member => member.id), ["founder", "manager", "junior"]);
  const changed = members.map(member => member.id === "exec" ? { ...member, department: "ACCOUNTS" as const } : member);
  assert.equal(chatGroups(changed[2], changed)[0].id, "department:ACCOUNTS");
  assert.equal(chatGroups(changed[3], changed)[0].id, "department:ACCOUNTS");
});

test("Personal chats are participant-only even for Founder, and departments remain isolated", () => {
  const personal = directChatChannel("manager", "exec");
  assert.equal(personal, directChatChannel("exec", "manager"));
  assert(canAccessChat(members[1], personal, members));
  assert(canAccessChat(members[2], personal, members));
  assert.equal(canAccessChat(members[0], personal, members), false);
  assert.equal(canAccessChat(members[3], personal, members), false);
  assert.equal(canAccessChat(members[4], "department:MARKETING", members), false);
  assert.equal(canAccessChat(members[2], directChatChannel("exec", "accounts"), members), false);
  assert.equal(canAccessChat(members[5], "department:MARKETING", members), false);
  assert.notEqual(directChatChannel("a:b", "c"), directChatChannel("a", "b:c"));
  const cycle = members.map(member => ({ ...member, department: null, reportsToId: member.id }));
  assert.equal(chatDepartment(cycle[2], cycle), null, "Malformed reporting cycles terminate");
});

test("A supervisor without an assigned department joins the departments in their reporting branch", () => {
  const gm: ChatMember = { id: "gm", name: "GM", role: "SALES_MANAGER", orgRole: "GENERAL_MANAGER", department: null, reportsToId: "founder", isActive: true };
  const tree = [...members.map(member => member.id === "manager" || member.id === "accounts" ? { ...member, reportsToId: "gm" } : member), gm];
  assert.deepEqual(chatGroups(gm, tree).map(group => group.id), ["department:MARKETING", "department:ACCOUNTS"]);
  assert(chatGroups(members[2], tree)[0].members.some(member => member.id === "gm"));
  assert.equal(chatGroups(members[2], tree)[0].members.some(member => member.id === "accounts"), false);
});

test("Chat APIs enforce membership, private messages, bounded history, validation and read ownership", async t => {
  const require = createRequire(import.meta.url);
  const { workAsyncStorage } = require("next/dist/server/app-render/work-async-storage.external");
  const { workUnitAsyncStorage } = require("next/dist/server/app-render/work-unit-async-storage.external");
  const organizationId = "legacy-sivan-films";
  let actor = members[2], signedIn = true;
  const messages: { id: string; channel: string; senderId: string; senderName: string; body: string; createdAt: Date }[] = [];
  let readWrites = 0;
  const stub = (target: object, key: string, value: unknown) => {
    const original = Reflect.get(target, key); Reflect.set(target, key, value);
    t.after(() => Reflect.set(target, key, original));
  };
  stub(prisma.user, "findUnique", async () => ({ ...actor, organizationId }));
  stub(prisma.user, "findMany", async () => members.filter(member => member.isActive).map(member => ({ ...member, organizationId })));
  stub(prisma.chatMessage, "findUnique", async ({ where }: { where: { id: string } }) => messages.find(message => message.id === where.id) ?? null);
  stub(prisma.chatMessage, "findFirst", async ({ where }: { where: { id: string; channel: string } }) => messages.find(message => message.id === where.id && message.channel === where.channel) ?? null);
  stub(prisma.chatMessage, "create", async ({ data }: { data: Omit<typeof messages[number], "createdAt"> }) => {
    const message = { ...data, createdAt: new Date() }; messages.push(message); return message;
  });
  stub(prisma.chatMessage, "findMany", async (query: { where: { channel: string }; take: number; orderBy: unknown; cursor?: { id: string }; skip?: number }) => {
    assert.equal(query.take, 51, "History must be bounded");
    const rows = messages.filter(message => message.channel === query.where.channel);
    return query.cursor ? [] : rows.slice().reverse();
  });
  stub(prisma.chatRead, "findMany", async () => []);
  stub(prisma, "$queryRaw", async () => messages);
  stub(prisma.chatMessage, "groupBy", async () => []);
  stub(prisma, "$executeRaw", async () => { readWrites++; return 1; });
  async function call(handler: (request: Request) => Promise<Response>, method: string, body?: unknown, query = "") {
    const token = await signSessionToken({ sub: actor.id, role: actor.role, name: actor.name, email: "chat@example.invalid" });
    return workAsyncStorage.run({ route: "/api/chat/messages" }, () => workUnitAsyncStorage.run({ type: "request", phase: "render", cookies: {
      get: (name: string) => signedIn && name === SESSION_COOKIE_NAME ? { value: token } : undefined,
    } }, () => handler(new Request(`http://localhost/api/chat/messages${query}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) }))));
  }
  const input = { id: "00000000-0000-4000-8000-000000000001", channel: "department:MARKETING", body: "  Hello team  " };
  assert.equal((await call(POST, "POST", input)).status, 201);
  assert.equal(messages[0].body, "Hello team");
  assert.equal(messages[0].senderId, "exec");
  assert.equal((await call(POST, "POST", input)).status, 200, "Retrying a send does not duplicate messages");
  assert.equal(messages.length, 1);
  assert.equal((await call(POST, "POST", { ...input, body: "different" })).status, 409);
  for (const body of ["  ", "x".repeat(4001)]) assert.equal((await call(POST, "POST", { ...input, body })).status, 400);
  assert.equal((await call(POST, "POST", { ...input, senderId: "founder" })).status, 400);
  assert.equal((await call(GET, "GET", undefined, "?channel=department:MARKETING")).status, 200);
  assert.equal((await call(GET, "GET", undefined, `?channel=department:MARKETING&after=${input.id}`)).status, 200);
  assert.equal((await call(GET, "GET", undefined, "?channel=department:MARKETING&before=missing")).status, 404);
  assert.equal((await call(GET, "GET", undefined, "?channel=department:MARKETING&before=x&after=y")).status, 400);
  assert.equal((await call(markRead, "POST", { channel: input.channel, messageId: input.id })).status, 200);
  assert.equal((await call(markRead, "POST", { channel: input.channel, messageId: "missing" })).status, 404);
  const response = await directoryGETWithContext();
  assert.equal(response.groups.length, 1);
  assert.equal(response.contacts.some((person: { id: string }) => person.id === "accounts"), false);
  const direct = { id: "00000000-0000-4000-8000-000000000002", channel: directChatChannel("exec", "manager"), body: "Private" };
  assert.equal((await call(POST, "POST", direct)).status, 201);
  actor = members[0];
  assert.equal((await call(GET, "GET", undefined, `?channel=${direct.channel}`)).status, 404, "Founder cannot read other people's personal messages");
  assert.equal((await call(markRead, "POST", { channel: direct.channel, messageId: direct.id })).status, 404);
  actor = members[4];
  assert.equal((await call(POST, "POST", input)).status, 404);
  assert.equal((await call(GET, "GET", undefined, "?channel=department:MARKETING")).status, 404);
  assert.equal(readWrites, 1);
  signedIn = false;
  assert.equal((await call(GET, "GET", undefined, "?channel=department:MARKETING")).status, 401);
  assert.equal((await call(POST, "POST", input)).status, 401);
  assert.equal((await call(markRead, "POST", { channel: input.channel, messageId: input.id })).status, 401);

  async function directoryGETWithContext() {
    const response = await call(() => directoryGET(), "GET");
    assert.equal(response.status, 200);
    return response.json();
  }
});
