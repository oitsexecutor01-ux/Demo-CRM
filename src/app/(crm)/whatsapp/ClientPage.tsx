"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCheck,
  Clock,
  FileText,
  Image as ImageIcon,
  Link2,
  MessageSquare,
  Paperclip,
  Plus,
  RefreshCw,
  Send,
  Settings,
  ShieldAlert,
  Sparkles,
  UserCheck,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { useLiveRefresh, useRealtimeConnected } from "@/components/RealtimeProvider";
import { SearchBox } from "@/components/SearchBox";
import { formatDateTime } from "@/lib/utils";

type FilterMode = "all" | "unread" | "unassigned" | "mine";

interface StaffMember {
  id: string;
  name: string;
  roleTitle?: string | null;
}

interface ConversationSummary {
  id: string;
  connectionId: string;
  connection?: {
    id: string;
    displayPhone: string;
    provider: string;
    connectionState: string;
  } | null;
  providerSenderId: string;
  phone: string;
  senderName?: string | null;
  linkedRecordType?: string | null;
  linkedRecordId?: string | null;
  companyId?: string | null;
  contactId?: string | null;
  enquiryId?: string | null;
  clientId?: string | null;
  dataRecordId?: string | null;
  ownerId?: string | null;
  owner?: StaffMember | null;
  lastCustomerMessageAt?: string | null;
  lastMessageAt?: string | null;
  lastMessagePreview?: string | null;
  optedOut: boolean;
  windowOpen: boolean;
  windowExpiresAt?: string | null;
  unreadCount: number;
}

interface WhatsAppMsg {
  id: string;
  direction: string;
  messageType: string;
  toPhone: string;
  templateName?: string | null;
  templateLanguage?: string | null;
  body: string;
  mediaUrl?: string | null;
  mediaMimeType?: string | null;
  mediaFilename?: string | null;
  status: "QUEUED" | "SENT" | "DELIVERED" | "READ" | "FAILED";
  errorMessage?: string | null;
  sentBy?: { id: string; name: string } | null;
  createdAt: string;
}

interface LinkedRecords {
  company?: { id: string; name: string; phone?: string | null; city?: string | null } | null;
  contact?: { id: string; name: string; phone?: string | null; whatsappNumber?: string | null; email?: string | null } | null;
  enquiry?: { id: string; title: string; stage: string; ownerId?: string | null } | null;
  client?: { id: string; clientCode: string } | null;
  dataRecord?: { id: string; companyName?: string | null; contactPerson?: string | null; phone?: string | null } | null;
}

interface TemplateItem {
  id: string;
  name: string;
  language: string;
  category: string;
  body: string;
  approvalState: string;
}

interface ConnectionItem {
  id: string;
  provider: string;
  accountId: string;
  phoneNumberId: string;
  displayPhone: string;
  connectionState: string;
  healthStatus: string;
  lastWebhookAt?: string | null;
  lastError?: string | null;
}

const QUICK_REPLIES = [
  "Hello! Thanks for reaching out. How can we help you today?",
  "Thank you! Our team is reviewing your request and will get back shortly.",
  "Could you please share your preferred date and requirements?",
];

export default function WhatsAppInboxPage() {
  const realtimeConnected = useRealtimeConnected();
  const [filter, setFilter] = useState<FilterMode>("all");
  const [search, setSearch] = useState("");
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Active thread state
  const [activeConv, setActiveConv] = useState<ConversationSummary | null>(null);
  const [messages, setMessages] = useState<WhatsAppMsg[]>([]);
  const [linkedRecords, setLinkedRecords] = useState<LinkedRecords>({});
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);

  // Composer state with per-conversation draft preservation
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [showTemplates, setShowTemplates] = useState(false);
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState<string>("");
  const [attachmentMode, setAttachmentMode] = useState<"NONE" | "IMAGE" | "DOCUMENT">("NONE");
  const [mediaUrl, setMediaUrl] = useState("");
  const [mediaFilename, setMediaFilename] = useState("");

  // Customer panel actions
  const [linkMode, setLinkMode] = useState<"NONE" | "CREATE_ENQUIRY" | "EXISTING">("NONE");
  const [newCompanyName, setNewCompanyName] = useState("");
  const [newContactName, setNewContactName] = useState("");
  const [newEnquiryTitle, setNewEnquiryTitle] = useState("");
  const [existingType, setExistingType] = useState<"ENQUIRY" | "CLIENT" | "COMPANY" | "CONTACT" | "DATA_RECORD">("ENQUIRY");
  const [existingId, setExistingId] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState("");

  // New Chat modal
  const [showNewChat, setShowNewChat] = useState(false);
  const [newChatPhone, setNewChatPhone] = useState("");
  const [newChatName, setNewChatName] = useState("");
  const [newChatInbound, setNewChatInbound] = useState("");
  const [newChatError, setNewChatError] = useState("");

  // Connection settings modal
  const [showSettings, setShowSettings] = useState(false);
  const [connections, setConnections] = useState<ConnectionItem[]>([]);
  const [canManageConnections, setCanManageConnections] = useState(false);
  const [connError, setConnError] = useState("");
  const [connForm, setConnForm] = useState({
    provider: "META_CLOUD",
    accountId: "",
    phoneNumberId: "",
    displayPhone: "",
  });

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const loadConversations = useCallback(async (signal?: AbortSignal) => {
    try {
      const qs = new URLSearchParams({ filter, search });
      const res = await fetch(`/api/whatsapp/conversations?${qs}`, { cache: "no-store", signal });
      const json = await res.json().catch(() => ({}));
      if (res.ok && !signal?.aborted) {
        setConversations(json.conversations || []);
      }
    } catch (err) {
      if (signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) {
        return;
      }
    } finally {
      if (!signal?.aborted) setLoadingList(false);
    }
  }, [filter, search]);

  const loadThread = useCallback(async (convId: string, markRead = true) => {
    setLoadingThread(true);
    try {
      const res = await fetch(`/api/whatsapp/conversations/${convId}`, { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        setActiveConv(json.conversation);
        setMessages(json.messages || []);
        setLinkedRecords(json.linkedRecords || {});
        setStaffList(json.staffList || []);
        setSendError("");
        if (markRead) {
          await fetch(`/api/whatsapp/conversations/${convId}/read`, { method: "POST" }).catch(() => {});
          setConversations((prev) =>
            prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c)),
          );
        }
      }
    } finally {
      setLoadingThread(false);
    }
  }, []);

  const loadTemplates = useCallback(async () => {
    const res = await fetch("/api/whatsapp/templates", { cache: "no-store" });
    const json = await res.json().catch(() => ({}));
    if (res.ok) setTemplates(json.templates || []);
  }, []);

  const loadConnections = useCallback(async () => {
    const res = await fetch("/api/whatsapp/connections", { cache: "no-store" });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      setConnections(json.connections || []);
      setCanManageConnections(Boolean(json.canManage));
      setConnError("");
    } else {
      setConnError(json.error || "Unable to load connection settings.");
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void loadConversations(controller.signal);
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [loadConversations]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadTemplates();
      void loadConnections();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadTemplates, loadConnections]);

  useEffect(() => {
    if (!selectedId) return;
    const timer = setTimeout(() => {
      void loadThread(selectedId, true);
    }, 0);
    return () => clearTimeout(timer);
  }, [selectedId, loadThread]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  useLiveRefresh(["whatsapp"], () => {
    void loadConversations();
    if (selectedId) void loadThread(selectedId, true);
  });

  // Fallback controlled polling when socket relay is disconnected
  useEffect(() => {
    if (realtimeConnected) return;
    const timer = setInterval(() => {
      void loadConversations();
      if (selectedId) void loadThread(selectedId, false);
    }, 12000);
    return () => clearInterval(timer);
  }, [realtimeConnected, loadConversations, loadThread, selectedId]);

  const currentDraft = selectedId ? drafts[selectedId] ?? "" : "";
  const setCurrentDraft = (val: string) => {
    if (!selectedId) return;
    setDrafts((prev) => ({ ...prev, [selectedId]: val }));
  };

  const approvedTemplates = useMemo(
    () => templates.filter((t) => t.approvalState === "APPROVED"),
    [templates],
  );

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv || sending) return;

    const isTemplate = !activeConv.windowOpen || showTemplates;
    const messageType = isTemplate
      ? "TEMPLATE"
      : attachmentMode !== "NONE"
        ? attachmentMode
        : "TEXT";

    if (messageType === "TEXT" && !currentDraft.trim()) return;
    if (messageType === "TEMPLATE" && !selectedTemplate) {
      setSendError("Select an approved template to send.");
      return;
    }

    setSending(true);
    setSendError("");
    const clientRequestId =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `wa_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    try {
      const tplObj = approvedTemplates.find((t) => t.name === selectedTemplate);
      const res = await fetch(`/api/whatsapp/conversations/${activeConv.id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          body: messageType === "TEMPLATE" ? (currentDraft.trim() || tplObj?.body || "") : currentDraft.trim(),
          messageType,
          clientRequestId,
          templateName: messageType === "TEMPLATE" ? selectedTemplate : undefined,
          templateLanguage: messageType === "TEMPLATE" ? tplObj?.language : undefined,
          mediaUrl: attachmentMode !== "NONE" ? mediaUrl.trim() : undefined,
          mediaFilename: attachmentMode === "DOCUMENT" ? mediaFilename.trim() || "document.pdf" : undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok && !json.message) {
        setSendError(json.error || "Failed to send message.");
      } else {
        setCurrentDraft("");
        setAttachmentMode("NONE");
        setMediaUrl("");
        setMediaFilename("");
        setShowTemplates(false);
        await loadThread(activeConv.id, true);
        await loadConversations();
      }
    } finally {
      setSending(false);
    }
  };

  const handleAssignOwner = async (ownerId: string) => {
    if (!activeConv) return;
    setActionBusy(true);
    try {
      const res = await fetch(`/api/whatsapp/conversations/${activeConv.id}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ownerId: ownerId || null }),
      });
      if (res.ok) {
        await loadThread(activeConv.id, false);
        await loadConversations();
      }
    } finally {
      setActionBusy(false);
    }
  };

  const handleCreateEnquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv) return;
    setActionBusy(true);
    setActionMsg("");
    try {
      const res = await fetch(`/api/whatsapp/conversations/${activeConv.id}/link`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "CREATE_ENQUIRY",
          companyName: newCompanyName,
          contactName: newContactName,
          enquiryTitle: newEnquiryTitle,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionMsg(json.error || "Failed to create enquiry.");
      } else {
        setLinkMode("NONE");
        setNewCompanyName("");
        setNewContactName("");
        setNewEnquiryTitle("");
        setActionMsg("Enquiry created and linked.");
        await loadThread(activeConv.id, false);
        await loadConversations();
      }
    } finally {
      setActionBusy(false);
    }
  };

  const handleLinkExisting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv || !existingId.trim()) return;
    setActionBusy(true);
    setActionMsg("");
    try {
      const res = await fetch(`/api/whatsapp/conversations/${activeConv.id}/link`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "EXISTING",
          recordType: existingType,
          recordId: existingId.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionMsg(json.error || "Unable to link record.");
      } else {
        setLinkMode("NONE");
        setExistingId("");
        setActionMsg("Record linked.");
        await loadThread(activeConv.id, false);
        await loadConversations();
      }
    } finally {
      setActionBusy(false);
    }
  };

  const handleToggleOptOut = async () => {
    if (!activeConv) return;
    setActionBusy(true);
    try {
      await fetch(`/api/whatsapp/conversations/${activeConv.id}/opt-out`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ optedOut: !activeConv.optedOut }),
      });
      await loadThread(activeConv.id, false);
      await loadConversations();
    } finally {
      setActionBusy(false);
    }
  };

  const handleStartNewChat = async (e: React.FormEvent) => {
    e.preventDefault();
    setNewChatError("");
    const res = await fetch("/api/whatsapp/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        phone: newChatPhone,
        senderName: newChatName || undefined,
        simulateInboundText: newChatInbound.trim() || undefined,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setNewChatError(json.error || "Failed to start conversation.");
      return;
    }
    setShowNewChat(false);
    setNewChatPhone("");
    setNewChatName("");
    setNewChatInbound("");
    await loadConversations();
    if (json.conversation?.id) {
      setSelectedId(json.conversation.id);
    }
  };

  const handleConnectBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    setConnError("");
    const res = await fetch("/api/whatsapp/connections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(connForm),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      setConnForm({ provider: "META_CLOUD", accountId: "", phoneNumberId: "", displayPhone: "" });
      await loadConnections();
    } else {
      setConnError(json.error || "Failed to save connection.");
    }
  };

  const handleConnectionAction = async (id: string, action: "RECONNECT" | "DISCONNECT" | "TEST_HEALTH") => {
    await fetch(`/api/whatsapp/connections/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    await loadConnections();
  };

  const renderDeliveryIcon = (msg: WhatsAppMsg) => {
    if (msg.direction !== "OUTBOUND") return null;
    if (msg.status === "QUEUED") return <Clock className="h-3.5 w-3.5 text-slate-400" aria-label="Queued" />;
    if (msg.status === "SENT") return <Check className="h-3.5 w-3.5 text-slate-400" aria-label="Sent" />;
    if (msg.status === "DELIVERED") return <CheckCheck className="h-3.5 w-3.5 text-slate-500" aria-label="Delivered" />;
    if (msg.status === "READ") return <CheckCheck className="h-3.5 w-3.5 text-sky-500" aria-label="Read" />;
    return <AlertCircle className="h-3.5 w-3.5 text-rose-500" aria-label="Failed" />;
  };

  return (
    <div className="flex h-[calc(100vh-7rem)] flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            <MessageSquare className="h-6 w-6 text-emerald-600" />
            WhatsApp Shared Inbox
          </h1>
          <p className="text-xs text-slate-500">
            Receive and reply to customer WhatsApp messages directly inside OITS CRM.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
              realtimeConnected ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
            }`}
          >
            {realtimeConnected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            {realtimeConnected ? "Live" : "Polling"}
          </span>
          <button
            type="button"
            onClick={() => {
              void loadConversations();
              if (selectedId) void loadThread(selectedId, false);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setShowNewChat(true);
              setNewChatError("");
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <Plus className="h-3.5 w-3.5" />
            New Chat
          </button>
          <button
            type="button"
            onClick={() => {
              setShowSettings(true);
              void loadConnections();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Settings className="h-3.5 w-3.5" />
            Connection Settings
          </button>
        </div>
      </div>

      {/* Main 3-column Shared Inbox */}
      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden rounded-2xl border border-slate-200 bg-white lg:grid-cols-12">
        {/* Column 1: Conversation List */}
        <div
          className={`flex min-h-0 flex-col border-r border-slate-200 lg:col-span-4 xl:col-span-3 ${
            selectedId ? "hidden lg:flex" : "flex"
          }`}
        >
          <div className="space-y-2 border-b border-slate-100 p-3">
            <SearchBox
              value={search}
              onChange={setSearch}
              label="Search WhatsApp conversations"
              placeholder="Name, phone or message…"
            />
            <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1">
              {(["all", "unread", "unassigned", "mine"] as FilterMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setFilter(mode)}
                  className={`rounded-lg px-2 py-1 text-xs font-medium capitalize transition ${
                    filter === mode
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {loadingList ? (
              <div className="p-4 text-center text-xs text-slate-400">Loading conversations…</div>
            ) : conversations.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No WhatsApp conversations match this filter.
              </div>
            ) : (
              conversations.map((conv) => {
                const isSelected = conv.id === selectedId;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => setSelectedId(conv.id)}
                    className={`w-full px-3.5 py-3 text-left transition hover:bg-slate-50 ${
                      isSelected ? "bg-emerald-50/60" : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {conv.senderName || conv.phone}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">{conv.phone}</p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="text-[10px] text-slate-400">
                          {conv.lastMessageAt ? formatDateTime(conv.lastMessageAt) : ""}
                        </span>
                        {conv.unreadCount > 0 && (
                          <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            {conv.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="mt-1 truncate text-xs text-slate-600">
                      {conv.lastMessagePreview || "No messages yet"}
                    </p>
                    <div className="mt-1.5 flex items-center gap-1.5 text-[10px]">
                      <span
                        className={`rounded-full px-2 py-0.5 font-medium ${
                          conv.owner
                            ? "bg-slate-100 text-slate-700"
                            : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {conv.owner ? conv.owner.name : "Unassigned"}
                      </span>
                      {conv.linkedRecordType && (
                        <span className="rounded-full bg-sky-50 px-2 py-0.5 font-medium text-sky-700">
                          {conv.linkedRecordType}
                        </span>
                      )}
                      {conv.optedOut && (
                        <span className="rounded-full bg-rose-50 px-2 py-0.5 font-medium text-rose-700">
                          Opted Out
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Column 2: Conversation Panel */}
        <div
          className={`flex min-h-0 flex-col border-r border-slate-200 lg:col-span-5 xl:col-span-6 ${
            selectedId ? "flex" : "hidden lg:flex"
          }`}
        >
          {!activeConv ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-slate-400">
              <MessageSquare className="mb-2 h-10 w-10 text-slate-300" />
              <p className="text-sm font-medium text-slate-600">Select a conversation</p>
              <p className="text-xs">Choose a WhatsApp thread on the left to view messages and reply.</p>
            </div>
          ) : (
            <>
              {/* Thread Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedId(null)}
                    className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 lg:hidden"
                    aria-label="Back to conversations"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      {activeConv.senderName || activeConv.phone}
                    </h2>
                    <p className="text-xs text-slate-500">{activeConv.phone}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                      activeConv.windowOpen
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-amber-50 text-amber-700"
                    }`}
                  >
                    {activeConv.windowOpen ? "24h Window Open" : "Template Required"}
                  </span>
                </div>
              </div>

              {/* Messages List */}
              <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/60 p-4">
                {loadingThread ? (
                  <p className="text-center text-xs text-slate-400">Loading messages…</p>
                ) : messages.length === 0 ? (
                  <p className="text-center text-xs text-slate-400">No messages in this thread yet.</p>
                ) : (
                  messages.map((msg) => {
                    const isOutbound = msg.direction === "OUTBOUND";
                    return (
                      <div
                        key={msg.id}
                        className={`flex ${isOutbound ? "justify-end" : "justify-start"}`}
                      >
                        <div
                          className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-sm shadow-sm ${
                            isOutbound
                              ? "bg-emerald-600 text-white"
                              : "border border-slate-200 bg-white text-slate-900"
                          }`}
                        >
                          <div className="mb-1 flex items-center justify-between gap-3 text-[10px] opacity-80">
                            <span className="font-semibold">
                              {isOutbound
                                ? msg.sentBy?.name || "Staff"
                                : activeConv.senderName || activeConv.phone}
                            </span>
                            {msg.templateName && (
                              <span className="rounded bg-black/15 px-1.5 py-0.5">
                                Template: {msg.templateName}
                              </span>
                            )}
                          </div>

                          {msg.mediaUrl && (
                            <div className="mb-1.5 rounded-lg bg-black/10 p-2 text-xs">
                              <a
                                href={msg.mediaUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 underline"
                              >
                                {msg.messageType === "IMAGE" ? (
                                  <ImageIcon className="h-3.5 w-3.5" />
                                ) : (
                                  <FileText className="h-3.5 w-3.5" />
                                )}
                                {msg.mediaFilename || msg.mediaUrl}
                              </a>
                            </div>
                          )}

                          <p className="whitespace-pre-wrap break-words">{msg.body}</p>

                          <div
                            className={`mt-1 flex items-center justify-end gap-1.5 text-[10px] ${
                              isOutbound ? "text-emerald-100" : "text-slate-400"
                            }`}
                          >
                            <span>{formatDateTime(msg.createdAt)}</span>
                            {renderDeliveryIcon(msg)}
                            {isOutbound && <span className="capitalize">{msg.status.toLowerCase()}</span>}
                          </div>

                          {msg.status === "FAILED" && msg.errorMessage && (
                            <p className="mt-1 rounded bg-rose-900/40 px-2 py-1 text-[11px] text-rose-100">
                              Failure: {msg.errorMessage}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Composer */}
              <div className="border-t border-slate-200 bg-white p-3">
                {activeConv.optedOut ? (
                  <div className="flex items-center gap-2 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    This recipient has opted out. Outbound messages are blocked until opt-in is recorded.
                  </div>
                ) : (
                  <form onSubmit={handleSend} className="space-y-2">
                    {!activeConv.windowOpen && (
                      <div className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
                        24-hour customer-service window is closed. Select an approved template to message this customer.
                      </div>
                    )}

                    {/* Quick replies */}
                    {activeConv.windowOpen && !showTemplates && (
                      <div className="flex flex-wrap gap-1.5">
                        {QUICK_REPLIES.map((qr) => (
                          <button
                            key={qr}
                            type="button"
                            onClick={() => setCurrentDraft(qr)}
                            className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-600 hover:bg-slate-100"
                          >
                            {qr.slice(0, 38)}…
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Template Picker */}
                    {(!activeConv.windowOpen || showTemplates) && (
                      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2">
                        <Sparkles className="h-4 w-4 text-emerald-600" />
                        <select
                          value={selectedTemplate}
                          onChange={(e) => setSelectedTemplate(e.target.value)}
                          className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                        >
                          <option value="">Choose approved template…</option>
                          {approvedTemplates.map((t) => (
                            <option key={t.id} value={t.name}>
                              {t.name} ({t.language}) — {t.body.slice(0, 50)}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {/* Attachment URL bar */}
                    {attachmentMode !== "NONE" && (
                      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2">
                        <input
                          type="url"
                          value={mediaUrl}
                          onChange={(e) => setMediaUrl(e.target.value)}
                          placeholder={attachmentMode === "IMAGE" ? "https://.../image.jpg" : "https://.../brochure.pdf"}
                          className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs"
                          required
                        />
                        {attachmentMode === "DOCUMENT" && (
                          <input
                            type="text"
                            value={mediaFilename}
                            onChange={(e) => setMediaFilename(e.target.value)}
                            placeholder="Filename (e.g. quote.pdf)"
                            className="w-40 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => setAttachmentMode("NONE")}
                          className="text-slate-400 hover:text-slate-600"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    )}

                    {sendError && (
                      <p role="alert" className="text-xs text-rose-600">
                        {sendError}
                      </p>
                    )}

                    <div className="flex items-end gap-2">
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => setShowTemplates((v) => !v)}
                          title="Approved Templates"
                          className={`rounded-xl border p-2 text-xs ${
                            showTemplates || !activeConv.windowOpen
                              ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                              : "border-slate-200 text-slate-600 hover:bg-slate-50"
                          }`}
                        >
                          <Sparkles className="h-4 w-4" />
                        </button>
                        {activeConv.windowOpen && (
                          <button
                            type="button"
                            onClick={() =>
                              setAttachmentMode((m) =>
                                m === "NONE" ? "IMAGE" : m === "IMAGE" ? "DOCUMENT" : "NONE",
                              )
                            }
                            title="Attach Image or PDF"
                            className={`rounded-xl border p-2 text-xs ${
                              attachmentMode !== "NONE"
                                ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                                : "border-slate-200 text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            <Paperclip className="h-4 w-4" />
                          </button>
                        )}
                      </div>

                      <textarea
                        rows={2}
                        value={currentDraft}
                        onChange={(e) => setCurrentDraft(e.target.value)}
                        placeholder={
                          !activeConv.windowOpen || showTemplates
                            ? "Optional note (template body will be sent)…"
                            : "Type a WhatsApp reply…"
                        }
                        className="flex-1 resize-none rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                      />

                      <button
                        type="submit"
                        disabled={sending}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <Send className="h-4 w-4" />
                        {sending ? "Sending" : "Send"}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </>
          )}
        </div>

        {/* Column 3: Customer Panel */}
        <div className="hidden min-h-0 flex-col overflow-y-auto p-4 lg:col-span-3 lg:flex">
          {!activeConv ? (
            <p className="text-xs text-slate-400">Customer details and linking appear here.</p>
          ) : (
            <div className="space-y-5">
              {/* Assignment */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                  <UserCheck className="h-3.5 w-3.5" />
                  Assigned Owner
                </label>
                <select
                  value={activeConv.ownerId || ""}
                  disabled={actionBusy}
                  onChange={(e) => void handleAssignOwner(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800"
                >
                  <option value="">Unassigned</option>
                  {staffList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} {s.roleTitle ? `(${s.roleTitle})` : ""}
                    </option>
                  ))}
                </select>
              </div>

              {/* Linked CRM Record */}
              <div className="space-y-2 border-t border-slate-100 pt-4">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                    <Link2 className="h-3.5 w-3.5" />
                    Linked Record
                  </span>
                  {activeConv.linkedRecordType && (
                    <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
                      {activeConv.linkedRecordType}
                    </span>
                  )}
                </div>

                {linkedRecords.enquiry && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                    <p className="font-bold text-slate-900">{linkedRecords.enquiry.title}</p>
                    <p className="text-slate-500">Stage: {linkedRecords.enquiry.stage}</p>
                  </div>
                )}
                {linkedRecords.client && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                    <p className="font-bold text-slate-900">Client {linkedRecords.client.clientCode}</p>
                  </div>
                )}
                {linkedRecords.company && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                    <p className="font-semibold text-slate-900">{linkedRecords.company.name}</p>
                    {linkedRecords.contact && (
                      <p className="text-slate-600">{linkedRecords.contact.name}</p>
                    )}
                  </div>
                )}
                {linkedRecords.dataRecord && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                    <p className="font-semibold text-slate-900">
                      {linkedRecords.dataRecord.companyName || linkedRecords.dataRecord.contactPerson}
                    </p>
                    <p className="text-slate-500">{linkedRecords.dataRecord.phone}</p>
                  </div>
                )}
                {!activeConv.linkedRecordType && (
                  <p className="text-xs text-amber-700">
                    New sender — review and link an existing record or create an Enquiry.
                  </p>
                )}

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setLinkMode(linkMode === "CREATE_ENQUIRY" ? "NONE" : "CREATE_ENQUIRY")}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    New Enquiry
                  </button>
                  <button
                    type="button"
                    onClick={() => setLinkMode(linkMode === "EXISTING" ? "NONE" : "EXISTING")}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Link Existing
                  </button>
                </div>

                {actionMsg && <p className="text-xs text-emerald-700">{actionMsg}</p>}

                {linkMode === "CREATE_ENQUIRY" && (
                  <form onSubmit={handleCreateEnquiry} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <input
                      type="text"
                      required
                      value={newCompanyName}
                      onChange={(e) => setNewCompanyName(e.target.value)}
                      placeholder="Business / Customer name"
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      required
                      value={newContactName}
                      onChange={(e) => setNewContactName(e.target.value)}
                      placeholder="Contact person name"
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      required
                      value={newEnquiryTitle}
                      onChange={(e) => setNewEnquiryTitle(e.target.value)}
                      placeholder="Enquiry title (e.g. Website project)"
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={actionBusy}
                      className="w-full rounded-lg bg-emerald-600 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      Create & Link Enquiry
                    </button>
                  </form>
                )}

                {linkMode === "EXISTING" && (
                  <form onSubmit={handleLinkExisting} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <select
                      value={existingType}
                      onChange={(e) => setExistingType(e.target.value as typeof existingType)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="ENQUIRY">Enquiry</option>
                      <option value="CLIENT">Client</option>
                      <option value="COMPANY">Company</option>
                      <option value="CONTACT">Contact</option>
                      <option value="DATA_RECORD">Data Collection</option>
                    </select>
                    <input
                      type="text"
                      required
                      value={existingId}
                      onChange={(e) => setExistingId(e.target.value)}
                      placeholder="Record ID"
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={actionBusy}
                      className="w-full rounded-lg bg-slate-900 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      Link Record
                    </button>
                  </form>
                )}
              </div>

              {/* Consent / Opt-out */}
              <div className="space-y-2 border-t border-slate-100 pt-4">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  Messaging Consent
                </span>
                <p className="text-xs text-slate-600">
                  Status: {activeConv.optedOut ? "Opted out" : "Permitted"}
                </p>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void handleToggleOptOut()}
                  className={`w-full rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                    activeConv.optedOut
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-rose-200 bg-rose-50 text-rose-700"
                  }`}
                >
                  {activeConv.optedOut ? "Record Opt-In" : "Mark Opted Out"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* New Chat Modal */}
      {showNewChat && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Start WhatsApp Conversation</h3>
              <button
                type="button"
                onClick={() => setShowNewChat(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleStartNewChat} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Customer Phone</label>
                <input
                  type="text"
                  required
                  value={newChatPhone}
                  onChange={(e) => setNewChatPhone(e.target.value)}
                  placeholder="+91 9876543210"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Customer Name (optional)</label>
                <input
                  type="text"
                  value={newChatName}
                  onChange={(e) => setNewChatName(e.target.value)}
                  placeholder="e.g. Arun Kumar"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              {connections.some((c) => c.connectionState === "CONNECTED" && c.provider === "SANDBOX") && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Simulate Customer Message (Sandbox test, optional)
                  </label>
                  <input
                    type="text"
                    value={newChatInbound}
                    onChange={(e) => setNewChatInbound(e.target.value)}
                    placeholder='e.g. "I need a website"'
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Leave empty to send an Approved Template first, or enter a message to test a 24h open window.
                  </p>
                </div>
              )}
              {newChatError && <p className="text-xs text-rose-600">{newChatError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewChat(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Open Chat
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Connection Settings Modal */}
      {showSettings && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">WhatsApp Connection Settings</h3>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {connError && (
              <p role="alert" className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {connError}
              </p>
            )}

            <div className="space-y-3">
              {connections.length === 0 ? (
                <p className="text-xs text-slate-500">No WhatsApp business connections configured yet.</p>
              ) : (
                connections.map((conn) => (
                  <div
                    key={conn.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 text-xs"
                  >
                    <div>
                      <p className="font-bold text-slate-900">
                        {conn.displayPhone || conn.phoneNumberId} ({conn.provider})
                      </p>
                      <p className="text-slate-500">
                        Account: {conn.accountId} · State: {conn.connectionState} · Health: {conn.healthStatus}
                      </p>
                    </div>
                    {canManageConnections && (
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleConnectionAction(conn.id, "TEST_HEALTH")}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Check
                        </button>
                        {conn.connectionState === "DISCONNECTED" ? (
                          <button
                            type="button"
                            onClick={() => void handleConnectionAction(conn.id, "RECONNECT")}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 font-medium text-white"
                          >
                            Reconnect
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleConnectionAction(conn.id, "DISCONNECT")}
                            className="rounded-lg bg-rose-50 px-2.5 py-1 font-medium text-rose-700"
                          >
                            Disconnect
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {canManageConnections ? (
              <form onSubmit={handleConnectBusiness} className="mt-5 space-y-3 border-t border-slate-100 pt-4">
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-600">
                  Connect Business Number
                </h4>
                <div className="grid gap-2 sm:grid-cols-2">
                  <select
                    value={connForm.provider}
                    onChange={(e) => setConnForm((f) => ({ ...f, provider: e.target.value }))}
                    className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  >
                    <option value="META_CLOUD">Meta Cloud API</option>
                    <option value="TWILIO">Twilio WhatsApp</option>
                    <option value="SANDBOX">Sandbox Test</option>
                  </select>
                  <input
                    type="text"
                    required
                    value={connForm.displayPhone}
                    onChange={(e) => setConnForm((f) => ({ ...f, displayPhone: e.target.value }))}
                    placeholder="Display Phone (+91...)"
                    className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={connForm.accountId}
                    onChange={(e) => setConnForm((f) => ({ ...f, accountId: e.target.value }))}
                    placeholder="WABA / Account ID"
                    className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={connForm.phoneNumberId}
                    onChange={(e) => setConnForm((f) => ({ ...f, phoneNumberId: e.target.value }))}
                    placeholder="Phone Number ID"
                    className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Save Connection
                </button>
              </form>
            ) : (
              <p className="mt-4 text-xs text-slate-500">
                Only administrators can add, reconnect, or disconnect WhatsApp numbers.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
