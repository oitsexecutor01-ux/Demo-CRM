"use client";

import { useLiveRefresh, useRealtimeConnected } from "@/components/RealtimeProvider";

import { useCallback, useEffect, useRef, useState } from "react";
import { FollowUpSystemCard } from "./FollowUpSystemCard";
import { followUpChatEvent } from "@/lib/follow-up-chat-event";
import { parseCall, callLabel } from "@/lib/chat-call";
import { Send } from "lucide-react";
import type { ChatMessage } from "@/lib/chat-types";

function mergeMessages(previous: ChatMessage[], incoming: ChatMessage[]) {
  return [...new Map([...previous, ...incoming].map(message => [message.id, message])).values()]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export function ChatThread({ channel, userId, onSent }: { channel: string; userId: string; onSent: () => void }) {
  const realtime = useRealtimeConnected();
  const [openedAt] = useState(() => Date.now());
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [body, setBody] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");
  const [sendError, setSendError] = useState("");
  const [blocked, setBlocked] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const firstLoad = useRef(true);
  const nearBottom = useRef(true);
  const pending = useRef<{ id: string; body: string } | null>(null);
  const latestFetched = useRef<string | null>(null);
  const fetching = useRef(false);

  const load = useCallback(async (signal: AbortSignal) => {
    if (signal.aborted || fetching.current) return;
    fetching.current = true;
    try {
      const response = await fetch(`/api/chat/messages?${new URLSearchParams({ channel, ...(latestFetched.current ? { after: latestFetched.current } : {}) })}`, { cache: "no-store", signal });
      const data = await response.json();
      if (!response.ok) {
        if ([401, 403, 404].includes(response.status)) { setBlocked(true); setMessages([]); }
        throw new Error(data.error || "Unable to load messages.");
      }
      if (signal.aborted) return;
      if (firstLoad.current) { setHasMore(data.hasMore); firstLoad.current = false; }
      if (data.messages.length) latestFetched.current = data.messages.at(-1).id;
      setMessages(current => mergeMessages(current, [...data.messages, ...(data.callUpdates || [])])); setError(""); setBlocked(false);
    } catch (error) {
      if (!signal.aborted) setError(error instanceof Error ? error.message : "Unable to load messages.");
    } finally { fetching.current = false; if (!signal.aborted) setLoading(false); }
  }, [channel]);

  useLiveRefresh(["chat", "follow-ups", "team"], signal => load(signal));

  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve().then(() => load(controller.signal));
    const interval = setInterval(() => { if (!document.hidden && !realtime) void load(controller.signal); }, 5000);
    const refresh = () => { if (!document.hidden) void load(controller.signal); };
    document.addEventListener("visibilitychange", refresh);
    return () => { controller.abort(); clearInterval(interval); document.removeEventListener("visibilitychange", refresh); };
  }, [load, realtime]);

  const lastMessage = messages.at(-1);
  useEffect(() => {
    if (nearBottom.current && container.current) container.current.scrollTop = container.current.scrollHeight;
  }, [lastMessage?.id]);

  useEffect(() => {
    if (!lastMessage || document.hidden) return;
    const controller = new AbortController();
    // Only acknowledge the newest message after the user has scrolled to it.
    let marked = false;
    const mark = () => {
      if (document.hidden || !nearBottom.current || marked) return;
      marked = true;
      void fetch("/api/chat/read", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel, messageId: lastMessage.id }), signal: controller.signal,
      }).then(response => { if (!response.ok) marked = false; }).catch(() => { marked = false; });
    };
    mark();
    const element = container.current;
    element?.addEventListener("scroll", mark);
    document.addEventListener("visibilitychange", mark);
    return () => { controller.abort(); element?.removeEventListener("scroll", mark); document.removeEventListener("visibilitychange", mark); };
  }, [channel, lastMessage]);

  async function loadOlder() {
    if (!messages.length || loadingOlder) return;
    setLoadingOlder(true);
    const element = container.current;
    const previousHeight = element?.scrollHeight ?? 0;
    const previousTop = element?.scrollTop ?? 0;
    try {
      const response = await fetch(`/api/chat/messages?${new URLSearchParams({ channel, before: messages[0].id })}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load older messages.");
      nearBottom.current = false;
      setMessages(current => mergeMessages(current, data.messages)); setHasMore(data.hasMore); setError("");
      requestAnimationFrame(() => { if (element) element.scrollTop = previousTop + element.scrollHeight - previousHeight; });
    } catch (error) { setError(error instanceof Error ? error.message : "Unable to load older messages."); }
    finally { setLoadingOlder(false); }
  }

  async function send(event: React.FormEvent) {
    event.preventDefault();
    const text = body.trim();
    if (!text || sending || blocked) return;
    setSending(true); setSendError("");
    // Retrying after a lost response reuses the ID, so the message is not duplicated.
    if (pending.current?.body !== text) pending.current = { id: crypto.randomUUID(), body: text };
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch("/api/chat/messages", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel, ...pending.current }), signal: controller.signal,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to send message.");
      nearBottom.current = true;
      setMessages(current => mergeMessages(current, [data.message])); setBody(""); pending.current = null; onSent();
    } catch (error) {
      setSendError(controller.signal.aborted
        ? "CRM is taking longer than expected. Press Send again to retry safely."
        : error instanceof Error ? error.message : "Unable to send message.");
    } finally {
      clearTimeout(timeout);
      setSending(false);
    }
  }

  return <>
    <div ref={container} onScroll={() => {
      const element = container.current;
      if (element) nearBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80;
    }} role="log" aria-label="Chat messages" className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-slate-50/60 p-4 sm:p-6">
      {hasMore && <div className="text-center"><button type="button" disabled={loadingOlder} onClick={() => void loadOlder()} className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-indigo-600 disabled:opacity-50">{loadingOlder ? "Loading…" : "Load earlier messages"}</button></div>}
      {loading ? <p className="text-center text-sm text-slate-500">Loading messages…</p> : !messages.length && !blocked && <div className="py-16 text-center"><p className="font-semibold text-slate-700">Start the conversation</p><p className="mt-1 text-sm text-slate-500">Send the first message to this chat.</p></div>}
      {messages.map(message => {
        const call = parseCall(message);
        if (call) return <div key={message.id} className="mx-auto max-w-sm rounded-xl border border-slate-200 bg-white p-4 text-center text-sm text-slate-700"><p className="mb-2 font-semibold">{callLabel(call)}</p><p className="mb-2 text-xs">Started by {call.callerName}</p></div>;
        if (followUpChatEvent(message)) return <FollowUpSystemCard key={message.id} message={message} fresh={new Date(message.createdAt).getTime() >= openedAt} />;
        const own = message.senderId === userId;
        return <div key={message.id} className={`flex ${own ? "justify-end" : "justify-start"}`}>
          <div className={`max-w-[88%] rounded-2xl px-4 py-3 sm:max-w-[75%] ${own ? "rounded-br-sm bg-indigo-600 text-white" : "rounded-bl-sm border border-slate-200 bg-white text-slate-800"}`}>
            <p className={`mb-1 text-xs font-semibold ${own ? "text-indigo-100" : "text-indigo-600"}`}>{own ? "You" : message.senderName}</p>
            <p className="whitespace-pre-wrap break-words text-sm [overflow-wrap:anywhere]">{message.body}</p>
            <time dateTime={message.createdAt} className={`mt-1.5 block text-right text-[10px] ${own ? "text-indigo-100" : "text-slate-500"}`}>{new Date(message.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</time>
          </div>
        </div>;
      })}
    </div>
    {(sendError || error) && <p role="alert" className="border-t border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-700">{sendError || error}</p>}
    <form onSubmit={send} className="flex items-end gap-2 border-t border-slate-200 bg-white p-3 sm:p-4">
      <textarea aria-label="Message" placeholder="Write a message…" value={body} onChange={event => setBody(event.target.value)} maxLength={4000} rows={2} disabled={sending || blocked}
        onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }}
        className="min-h-12 min-w-0 flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 disabled:opacity-50" />
      <button type="submit" aria-label="Send message" disabled={sending || !body.trim() || blocked} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white disabled:opacity-50"><Send className="h-4 w-4" /><span className="hidden sm:inline">{sending ? "Sending…" : "Send"}</span></button>
    </form>
  </>;
}
