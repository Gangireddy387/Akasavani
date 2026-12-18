"use client";

import { FormEvent, TouchEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  api,
  type ChatConversation,
  type ChatMessage,
  type ChatPerson,
  type ChatRequest,
} from "@/shared/services/api-client";
import { useAuth } from "@/shared/providers/AuthProvider";
import { getRealtime } from "@/shared/realtime/socket";
import { startChatCall, type ChatCallSignal } from "@/shared/realtime/chatCall";
import {
  takePendingCallAccept,
  useChatCall,
  type IncomingChatCall,
} from "@/shared/providers/ChatCallProvider";
import { Banner, Button, Spinner, TextField } from "@/shared/components/ui";
import {
  IconAttach,
  IconCallEnd,
  IconChevronLeft,
  IconEmoji,
  IconMoreVert,
  IconSend,
  IconVideoCall,
} from "@/shared/components/NavIcons";
import { roleLabel } from "@/shared/utils/roles";
import { normalizeChatTheme } from "@/shared/chat/themes";

type SideTab = "chats" | "people" | "requests";

const SIDE_TAB_ORDER: SideTab[] = ["people", "requests", "chats"];

const CHAT_EMOJIS = [
  "😀", "😂", "🤣", "😊", "😍", "😘", "😎", "🤗", "🤩", "😇",
  "👍", "👎", "👏", "🙏", "💪", "🔥", "✨", "🎉", "❤️", "💔",
  "😂", "😢", "😭", "😡", "🤔", "😴", "🤝", "👋", "🙌", "💯",
  "📷", "📎", "📍", "🏠", "☀️", "🌧️", "🌸", "🇮🇳", "✅", "❗",
];

function assetUrl(url?: string) {
  if (!url) return "";
  if (/^https?:\/\//i.test(url)) return url;
  const base = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api").replace(
    /\/api\/?$/,
    "",
  );
  return `${base}${url.startsWith("/") ? url : `/${url}`}`;
}

function previewLine(msg?: ChatMessage | ChatConversation["lastMessage"] | null) {
  if (!msg) return "No messages yet";
  if ("deletedForEveryone" in msg && msg.deletedForEveryone) {
    return "This message was deleted";
  }
  if ("attachmentKind" in msg && msg.attachmentKind === "call") {
    return msg.attachmentName === "ended" ? "📹 Video call" : "📞 Missed video call";
  }
  if ("viewOnce" in msg && msg.viewOnce) {
    if (msg.viewOnceOpened) return "Opened";
    return msg.attachmentKind === "video" ? "🎥 View once video" : "📷 View once photo";
  }
  if ("attachmentKind" in msg && msg.attachmentKind && !msg.body?.trim()) {
    if (msg.attachmentKind === "image") return "📷 Photo";
    if (msg.attachmentKind === "video") return "🎥 Video";
    return `📎 ${msg.attachmentName || "File"}`;
  }
  return msg.body || "No messages yet";
}

export default function MessagesPage() {
  const { token, user } = useAuth();
  const { clearIncoming } = useChatCall();
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [sideTab, setSideTab] = useState<SideTab>("people");
  const [tabSlide, setTabSlide] = useState<"next" | "prev">("next");
  const inboxSwipeRef = useRef<{ x: number; y: number } | null>(null);
  const [people, setPeople] = useState<ChatPerson[]>([]);
  const [peopleQ, setPeopleQ] = useState("");
  const [busyPeople, setBusyPeople] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [groupTitle, setGroupTitle] = useState("");
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [incomingRequests, setIncomingRequests] = useState<ChatRequest[]>([]);
  const [requestBusyId, setRequestBusyId] = useState<string | null>(null);
  const [infoBanner, setInfoBanner] = useState("");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingPreview, setPendingPreview] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const [attachPreview, setAttachPreview] = useState<{
    url: string;
    name: string;
    kind: "image" | "video" | "file";
    mime?: string;
  } | null>(null);
  const [chatMenuOpen, setChatMenuOpen] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [msgMenuId, setMsgMenuId] = useState<string | null>(null);
  const [deletingMsgId, setDeletingMsgId] = useState<string | null>(null);
  const [viewOnce, setViewOnce] = useState(false);
  const [openingViewOnceId, setOpeningViewOnceId] = useState<string | null>(null);

  const [callPeer, setCallPeer] = useState<{
    userId: string;
    name: string;
    isCaller: boolean;
  } | null>(null);
  const [callStatus, setCallStatus] = useState("");
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const callApiRef = useRef<{ hangup: () => void } | null>(null);
  const callPeerIdRef = useRef<string | null>(null);
  const [mediaTick, setMediaTick] = useState(0);
  const threadRef = useRef<HTMLDivElement>(null);
  const draftRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const active = useMemo(
    () => conversations.find((c) => c.id === activeId) || null,
    [conversations, activeId],
  );

  const peerForCall = useMemo(() => {
    if (!active || active.type !== "direct" || !user) return null;
    return active.members.find((m) => m.id !== user.id) || null;
  }, [active, user]);

  const directPeerIds = useMemo(() => {
    if (!user) return new Set<string>();
    const ids = new Set<string>();
    for (const c of conversations) {
      if (c.type !== "direct") continue;
      const peer = c.members.find((m) => m.id !== user.id);
      if (peer) ids.add(peer.id);
    }
    return ids;
  }, [conversations, user]);

  const filteredPeople = useMemo(() => {
    const q = peopleQ.trim().toLowerCase();
    return people.filter((p) => {
      if (!q) return true;
      return p.name.toLowerCase().includes(q);
    });
  }, [people, peopleQ]);

  const filteredChats = useMemo(() => {
    const q = peopleQ.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        (c.lastMessage?.body || "").toLowerCase().includes(q),
    );
  }, [conversations, peopleQ]);

  async function loadInbox() {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      const data = await api.chatConversations(token);
      setConversations(data.conversations);
      if (data.conversations.length > 0) setSideTab("chats");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load chats");
    } finally {
      setLoading(false);
    }
  }

  async function loadPeople(q = "") {
    if (!token) return;
    setBusyPeople(true);
    try {
      const data = await api.chatPeople(token, q);
      setPeople(data.people);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load people");
    } finally {
      setBusyPeople(false);
    }
  }

  async function loadRequests() {
    if (!token) return;
    try {
      const data = await api.chatRequests(token);
      setIncomingRequests(data.requests);
    } catch {
      /* keep prior list */
    }
  }

  async function loadMessages(id: string) {
    if (!token) return;
    try {
      const data = await api.chatMessages(token, id);
      setMessages(data.messages);
      setConversations((prev) =>
        prev.map((c) => (c.id === id ? { ...c, unreadCount: 0 } : c)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load messages");
    }
  }

  useEffect(() => {
    void loadInbox();
    void loadPeople("");
    void loadRequests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      return;
    }
    void loadMessages(activeId);
    setEmojiOpen(false);
    setChatMenuOpen(false);
    setClearConfirmOpen(false);
    setMsgMenuId(null);
    clearPendingFile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, token]);

  useEffect(() => {
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight });
  }, [messages.length, activeId]);

  useEffect(() => {
    return () => {
      if (pendingPreview) URL.revokeObjectURL(pendingPreview);
    };
  }, [pendingPreview]);

  useEffect(() => {
    const socket = getRealtime();
    if (!socket || !user) return;

    function onMessage(payload: { message?: ChatMessage }) {
      const msg = payload?.message;
      if (!msg?.id) return;
      setConversations((prev) => {
        const next = prev.map((c) => {
          if (c.id !== msg.conversationId) return c;
          return {
            ...c,
            updatedAt: msg.createdAt,
            lastMessage: {
              id: msg.id,
              body: previewLine(msg),
              senderId: msg.senderId,
              senderName: msg.senderName,
              createdAt: msg.createdAt,
            },
            unreadCount:
              activeId === c.id || msg.senderId === user!.id
                ? 0
                : (c.unreadCount || 0) + 1,
          };
        });
        next.sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt));
        return next;
      });
      if (msg.conversationId === activeId) {
        setMessages((prev) =>
          prev.some((m) => m.id === msg.id) ? prev : [...prev, msg],
        );
        if (msg.senderId !== user!.id && token) {
          void api.chatMarkRead(token, msg.conversationId).catch(() => undefined);
        }
      }
    }

    function onRead(payload: {
      conversationId?: string;
      userId?: string;
      readAt?: string;
    }) {
      const conversationId = String(payload?.conversationId || "");
      const readerId = String(payload?.userId || "");
      const readAt = String(payload?.readAt || "");
      if (!conversationId || !readerId || !readAt || readerId === user!.id) return;
      const readMs = +new Date(readAt);
      setMessages((prev) =>
        prev.map((m) => {
          if (m.conversationId !== conversationId) return m;
          if (m.senderId !== user!.id) return m;
          if (+new Date(m.createdAt) > readMs) return m;
          return { ...m, status: "read" };
        }),
      );
    }

    function onConversation(payload: { conversation?: ChatConversation }) {
      const c = payload?.conversation;
      if (!c?.id) return;
      setConversations((prev) => {
        const others = prev.filter((x) => x.id !== c.id);
        return [c, ...others];
      });
      setSideTab("chats");
    }

    function onChatRequest(payload: { request?: ChatRequest }) {
      const req = payload?.request;
      if (!req?.id) return;
      setIncomingRequests((prev) =>
        prev.some((r) => r.id === req.id) ? prev : [req, ...prev],
      );
    }

    function onRequestResolved(payload: {
      requestId?: string;
      status?: string;
      conversation?: ChatConversation;
    }) {
      const requestId = String(payload?.requestId || "");
      if (requestId) {
        setIncomingRequests((prev) => prev.filter((r) => r.id !== requestId));
      }
      if (payload?.status === "accepted" && payload.conversation?.id) {
        const c = payload.conversation;
        setConversations((prev) => [c, ...prev.filter((x) => x.id !== c.id)]);
        setInfoBanner("Chat request accepted — you can message now");
      }
      if (payload?.status === "rejected") {
        setInfoBanner("Chat request was declined");
      }
    }

    function onCallSignal(payload: {
      action?: string;
      fromUserId?: string;
    }) {
      const action = String(payload?.action || "");
      const fromUserId = String(payload?.fromUserId || "");
      if (!fromUserId) return;
      if (action === "reject" || action === "end" || action === "cancel") {
        if (callPeer?.userId === fromUserId) {
          endCallLocal(action === "reject" ? "Call declined" : "Call ended");
        }
      }
    }

    function onMessageDeleted(payload: {
      conversationId?: string;
      messageId?: string;
      scope?: "me" | "everyone";
    }) {
      const conversationId = String(payload?.conversationId || "");
      const messageId = String(payload?.messageId || "");
      const scope = payload?.scope || "me";
      if (!conversationId || !messageId) return;

      if (scope === "me") {
        setMessages((prev) => prev.filter((m) => m.id !== messageId));
      } else {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId
              ? {
                  ...m,
                  body: "",
                  attachmentUrl: undefined,
                  attachmentName: undefined,
                  attachmentKind: undefined,
                  attachmentMime: undefined,
                  deletedForEveryone: true,
                }
              : m,
          ),
        );
      }

      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== conversationId) return c;
          if (c.lastMessage?.id !== messageId) return c;
          return {
            ...c,
            lastMessage: {
              ...c.lastMessage,
              body:
                scope === "everyone"
                  ? "This message was deleted"
                  : "Message deleted",
            },
          };
        }),
      );
    }

    socket.on("chat:message", onMessage);
    socket.on("chat:conversation", onConversation);
    socket.on("chat:read", onRead);
    socket.on("chat:request", onChatRequest);
    socket.on("chat:request-resolved", onRequestResolved);
    socket.on("chat:call", onCallSignal);
    function onViewOnceOpened(payload: {
      conversationId?: string;
      messageId?: string;
      openedBy?: string;
    }) {
      const conversationId = String(payload?.conversationId || "");
      const messageId = String(payload?.messageId || "");
      if (!conversationId || !messageId) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? {
                ...m,
                viewOnceOpened: true,
                attachmentUrl:
                  m.senderId === user?.id ? m.attachmentUrl : undefined,
              }
            : m,
        ),
      );
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== conversationId || c.lastMessage?.id !== messageId) return c;
          return {
            ...c,
            lastMessage: { ...c.lastMessage, body: "Opened" },
          };
        }),
      );
    }

    socket.on("chat:message-deleted", onMessageDeleted);
    socket.on("chat:view-once-opened", onViewOnceOpened);
    return () => {
      socket.off("chat:message", onMessage);
      socket.off("chat:conversation", onConversation);
      socket.off("chat:read", onRead);
      socket.off("chat:request", onChatRequest);
      socket.off("chat:request-resolved", onRequestResolved);
      socket.off("chat:call", onCallSignal);
      socket.off("chat:message-deleted", onMessageDeleted);
      socket.off("chat:view-once-opened", onViewOnceOpened);
    };
  }, [user, activeId, token, callPeer?.userId]);

  function clearPendingFile() {
    setPendingFile(null);
    setViewOnce(false);
    setPendingPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    if (fileRef.current) fileRef.current.value = "";
  }

  function onPickFile(file: File | null) {
    if (!file) return;
    if (file.size > 32 * 1024 * 1024) {
      setError("File too large (max 32MB)");
      return;
    }
    setPendingFile(file);
    if (
      file.type.startsWith("image/") ||
      file.type.startsWith("video/") ||
      file.type.startsWith("audio/")
    ) {
      setPendingPreview((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(file);
      });
    } else {
      setPendingPreview((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    }
  }

  async function toggleVoiceNote() {
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recordChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size) recordChunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordChunksRef.current, { type: "audio/webm" });
        const file = new File([blob], `voice-${Date.now()}.webm`, {
          type: "audio/webm",
        });
        onPickFile(file);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setError("");
    } catch {
      setError("Microphone permission needed for voice notes");
    }
  }

  function insertEmoji(emoji: string) {
    const input = draftRef.current;
    if (!input) {
      setDraft((d) => d + emoji);
      return;
    }
    const start = input.selectionStart ?? draft.length;
    const end = input.selectionEnd ?? draft.length;
    const next = draft.slice(0, start) + emoji + draft.slice(end);
    setDraft(next);
    window.requestAnimationFrame(() => {
      input.focus();
      const pos = start + emoji.length;
      input.setSelectionRange(pos, pos);
    });
  }

  async function openDirect(personId: string) {
    if (!token || openingId) return;
    setOpeningId(personId);
    setError("");
    setInfoBanner("");
    try {
      const result = await api.chatOpenDirect(token, personId);
      if (result.status === "open" && result.conversation) {
        setConversations((prev) => [
          result.conversation!,
          ...prev.filter((c) => c.id !== result.conversation!.id),
        ]);
        setActiveId(result.conversation.id);
        setSideTab("chats");
        setGroupOpen(false);
        return;
      }
      if (result.status === "incoming") {
        setSideTab("requests");
        void loadRequests();
        setInfoBanner(result.message || "Accept their chat request first");
        return;
      }
      setInfoBanner(
        result.message || "Chat request sent — wait for them to accept",
      );
      setSideTab("people");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open chat");
    } finally {
      setOpeningId(null);
    }
  }

  async function acceptRequest(id: string) {
    if (!token || requestBusyId) return;
    setRequestBusyId(id);
    setError("");
    try {
      const { conversation } = await api.chatAcceptRequest(token, id);
      setIncomingRequests((prev) => prev.filter((r) => r.id !== id));
      setConversations((prev) => [
        conversation,
        ...prev.filter((c) => c.id !== conversation.id),
      ]);
      setActiveId(conversation.id);
      setSideTab("chats");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not accept");
    } finally {
      setRequestBusyId(null);
    }
  }

  async function rejectRequest(id: string) {
    if (!token || requestBusyId) return;
    setRequestBusyId(id);
    setError("");
    try {
      await api.chatRejectRequest(token, id);
      setIncomingRequests((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reject");
    } finally {
      setRequestBusyId(null);
    }
  }

  async function createGroup(e: FormEvent) {
    e.preventDefault();
    if (!token || picked.length < 1) return;
    setError("");
    try {
      const { conversation } = await api.chatCreateGroup(
        token,
        groupTitle.trim() || "Group chat",
        picked,
      );
      setConversations((prev) => [
        conversation,
        ...prev.filter((c) => c.id !== conversation.id),
      ]);
      setActiveId(conversation.id);
      setSideTab("chats");
      setGroupOpen(false);
      setPicked([]);
      setGroupTitle("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create group");
    }
  }

  async function clearChatHistory() {
    if (!token || !activeId || clearing) return;
    setClearing(true);
    setError("");
    try {
      const { conversation } = await api.chatClearHistory(token, activeId);
      setMessages([]);
      setConversations((prev) =>
        prev.map((c) => (c.id === conversation.id ? conversation : c)),
      );
      setClearConfirmOpen(false);
      setChatMenuOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not clear chat");
    } finally {
      setClearing(false);
    }
  }

  async function openViewOnce(m: ChatMessage) {
    if (!token || !activeId || !m.viewOnce || openingViewOnceId) return;
    if (m.viewOnceOpened && m.senderId !== user?.id) {
      setError("This view-once media was already opened");
      return;
    }
    // Sender can open their own from attachmentUrl already on the message
    if (m.senderId === user?.id && m.attachmentUrl) {
      setAttachPreview({
        url: assetUrl(m.attachmentUrl),
        name: m.attachmentName || (m.attachmentKind === "video" ? "Video" : "Photo"),
        kind: (m.attachmentKind as "image" | "video") || "image",
        mime: m.attachmentMime,
      });
      return;
    }
    setOpeningViewOnceId(m.id);
    setError("");
    try {
      const opened = await api.chatOpenViewOnce(token, activeId, m.id);
      if (!opened.attachmentUrl) {
        setMessages((prev) =>
          prev.map((x) =>
            x.id === m.id ? { ...x, viewOnceOpened: true, attachmentUrl: undefined } : x,
          ),
        );
        setError("This view-once media was already opened");
        return;
      }
      setAttachPreview({
        url: assetUrl(opened.attachmentUrl),
        name:
          opened.attachmentName ||
          (opened.attachmentKind === "video" ? "Video" : "Photo"),
        kind: (opened.attachmentKind as "image" | "video") || "image",
        mime: opened.attachmentMime || undefined,
      });
      setMessages((prev) =>
        prev.map((x) =>
          x.id === m.id ? { ...x, viewOnceOpened: true, attachmentUrl: undefined } : x,
        ),
      );
    } catch (err) {
      setMessages((prev) =>
        prev.map((x) =>
          x.id === m.id ? { ...x, viewOnceOpened: true, attachmentUrl: undefined } : x,
        ),
      );
      setError(err instanceof Error ? err.message : "Could not open view-once media");
    } finally {
      setOpeningViewOnceId(null);
    }
  }

  async function deleteMessage(messageId: string, scope: "me" | "everyone") {
    if (!token || !activeId || deletingMsgId) return;
    setDeletingMsgId(messageId);
    setError("");
    setMsgMenuId(null);
    try {
      await api.chatDeleteMessage(token, activeId, messageId, scope);
      if (scope === "me") {
        setMessages((prev) => prev.filter((m) => m.id !== messageId));
      } else {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId
              ? {
                  ...m,
                  body: "",
                  attachmentUrl: undefined,
                  attachmentName: undefined,
                  attachmentKind: undefined,
                  attachmentMime: undefined,
                  deletedForEveryone: true,
                }
              : m,
          ),
        );
      }
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== activeId || c.lastMessage?.id !== messageId) return c;
          return {
            ...c,
            lastMessage: {
              ...c.lastMessage,
              body:
                scope === "everyone"
                  ? "This message was deleted"
                  : "Message deleted",
            },
          };
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete message");
    } finally {
      setDeletingMsgId(null);
    }
  }

  async function sendMessage(e: FormEvent) {
    e.preventDefault();
    if (!token || !activeId || sending || uploading) return;
    const text = draft.trim();
    if (!text && !pendingFile) return;

    setSending(true);
    setError("");
    try {
      let attachment:
        | {
            url: string;
            name?: string;
            kind: "image" | "video" | "file";
            mime?: string;
          }
        | undefined;

      if (pendingFile) {
        setUploading(true);
        const uploaded = await api.uploadChatFile(token, pendingFile);
        attachment = {
          url: uploaded.url,
          name: uploaded.name || pendingFile.name,
          kind: uploaded.kind,
          mime: uploaded.mime || pendingFile.type,
        };
        setUploading(false);
      }

      const sendAsViewOnce =
        viewOnce &&
        (attachment?.kind === "image" || attachment?.kind === "video");
      const { message } = await api.chatSendMessage(
        token,
        activeId,
        text,
        attachment,
        sendAsViewOnce,
      );
      setDraft("");
      clearPendingFile();
      setEmojiOpen(false);
      setMessages((prev) =>
        prev.some((m) => m.id === message.id) ? prev : [...prev, message],
      );
      setConversations((prev) => {
        const next = prev.map((c) =>
          c.id === activeId
            ? {
                ...c,
                updatedAt: message.createdAt,
                lastMessage: {
                  id: message.id,
                  body: previewLine(message),
                  senderId: message.senderId,
                  senderName: message.senderName,
                  createdAt: message.createdAt,
                },
              }
            : c,
        );
        next.sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt));
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send");
      setUploading(false);
    } finally {
      setSending(false);
    }
  }

  function endCallLocal(reason?: string) {
    const api = callApiRef.current;
    const peerId = callPeerIdRef.current;
    callApiRef.current = null;
    callPeerIdRef.current = null;
    if (api) {
      try {
        api.hangup();
      } catch {
        /* ignore */
      }
    } else if (peerId) {
      // Invite was sent before media ready — tell peer to stop ringing
      const socket = getRealtime();
      socket?.emit("chat:call", {
        action: "cancel",
        toUserId: peerId,
        fromName: user?.name || "User",
        conversationId: activeId || undefined,
      });
    }
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    remoteStreamRef.current = null;
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    setCallPeer(null);
    setMediaTick(0);
    setCallStatus(reason || "");
    window.setTimeout(() => setCallStatus(""), 2500);
  }

  async function beginCall(
    peer: { userId: string; name: string; conversationId?: string },
    isCaller: boolean,
  ) {
    const socket = getRealtime();
    if (!socket || !user || callApiRef.current) return;
    if (!socket.connected) {
      setError("You're offline — wait for ONLINE, then call again");
      return;
    }
    setError("");
    clearIncoming();

    const conversationId = peer.conversationId || activeId || undefined;
    callPeerIdRef.current = peer.userId;

    // Buffer peer signals while camera permission is pending (accept can arrive early)
    const bufferedSignals: ChatCallSignal[] = [];
    function bufferSignal(payload: ChatCallSignal) {
      if (String(payload.fromUserId || "") !== peer.userId) return;
      bufferedSignals.push(payload);
    }
    if (isCaller) {
      socket.on("chat:call", bufferSignal);
      socket.emit("chat:call", {
        action: "invite",
        toUserId: peer.userId,
        fromName: user.name,
        conversationId,
      });
      setCallPeer({ userId: peer.userId, name: peer.name, isCaller });
      setCallStatus("Calling…");
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: true,
      });
      localStreamRef.current = stream;
      setMediaTick((n) => n + 1);
      if (!isCaller) {
        setCallPeer({ userId: peer.userId, name: peer.name, isCaller });
        setCallStatus("Connecting…");
      }
      if (peer.conversationId) setActiveId(peer.conversationId);
      if (isCaller) socket.off("chat:call", bufferSignal);
      callApiRef.current = startChatCall({
        socket,
        localStream: stream,
        peerUserId: peer.userId,
        conversationId,
        fromName: user.name,
        isCaller,
        bufferedSignals: isCaller ? bufferedSignals : [],
        handlers: {
          onRemoteStream: (remote) => {
            remoteStreamRef.current = remote;
            setMediaTick((n) => n + 1);
            setCallStatus("On call");
          },
          onEnded: (reason) => {
            callApiRef.current = null;
            endCallLocal(reason);
          },
        },
      });
    } catch {
      if (isCaller) socket.off("chat:call", bufferSignal);
      if (isCaller) {
        socket.emit("chat:call", {
          action: "cancel",
          toUserId: peer.userId,
          fromName: user.name,
          conversationId,
        });
      }
      setError("Allow camera & mic to start a video call");
      endCallLocal();
    }
  }

  useEffect(() => {
    if (!callPeer) return;
    const localEl = localVideoRef.current;
    const localStream = localStreamRef.current;
    if (localEl && localStream) {
      if (localEl.srcObject !== localStream) localEl.srcObject = localStream;
      localEl.muted = true;
      localEl.playsInline = true;
      void localEl.play().catch(() => undefined);
    }
    const remoteEl = remoteVideoRef.current;
    const remoteStream = remoteStreamRef.current;
    if (remoteEl && remoteStream) {
      if (remoteEl.srcObject !== remoteStream) remoteEl.srcObject = remoteStream;
      remoteEl.playsInline = true;
      void remoteEl.play().catch(() => undefined);
    }
  }, [callPeer, mediaTick]);

  useEffect(() => {
    function startFromIncoming(call: IncomingChatCall) {
      void beginCall(
        {
          userId: call.fromUserId,
          name: call.fromName,
          conversationId: call.conversationId,
        },
        false,
      );
    }

    const pending = takePendingCallAccept();
    if (pending) startFromIncoming(pending);

    function onAcceptEvent(e: Event) {
      const detail = (e as CustomEvent<IncomingChatCall>).detail;
      if (detail?.fromUserId) startFromIncoming(detail);
    }
    window.addEventListener("akasavani-call-accept", onAcceptEvent);
    return () => window.removeEventListener("akasavani-call-accept", onAcceptEvent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, user?.id]);

  function placeLine(person: ChatPerson) {
    return [person.location?.village || person.location?.mandal, person.location?.district]
      .filter(Boolean)
      .join(", ");
  }

  function peerRole(person?: ChatPerson | null) {
    return roleLabel(person?.role);
  }

  function chatPeer(c: ChatConversation) {
    if (c.type !== "direct" || !user) return null;
    return c.members.find((m) => m.id !== user.id) || null;
  }

  function switchSideTab(next: SideTab) {
    if (next === sideTab) return;
    const from = SIDE_TAB_ORDER.indexOf(sideTab);
    const to = SIDE_TAB_ORDER.indexOf(next);
    setTabSlide(to > from ? "next" : "prev");
    setSideTab(next);
    if (next === "people" && !people.length) void loadPeople(peopleQ);
    if (next === "requests") void loadRequests();
  }

  function onInboxTouchStart(e: TouchEvent) {
    if (groupOpen) return;
    const t = e.changedTouches[0];
    if (!t) return;
    inboxSwipeRef.current = { x: t.clientX, y: t.clientY };
  }

  function onInboxTouchEnd(e: TouchEvent) {
    if (groupOpen || !inboxSwipeRef.current) return;
    const t = e.changedTouches[0];
    const start = inboxSwipeRef.current;
    inboxSwipeRef.current = null;
    if (!t || !start) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.35) return;
    const i = SIDE_TAB_ORDER.indexOf(sideTab);
    if (dx < 0 && i < SIDE_TAB_ORDER.length - 1) {
      switchSideTab(SIDE_TAB_ORDER[i + 1]);
      return;
    }
    if (dx > 0 && i > 0) switchSideTab(SIDE_TAB_ORDER[i - 1]);
  }

  return (
    <div className="page-stack chat-page">
      {error && (
        <Banner tone="danger" size="sm" title="Messages">
          {error}
        </Banner>
      )}
      {infoBanner && (
        <Banner tone="info" size="sm" title="Chat request">
          {infoBanner}
        </Banner>
      )}
      {callStatus && !callPeer && (
        <Banner tone="info" size="sm">
          {callStatus}
        </Banner>
      )}

      <div
        className={`chat-shell ${activeId ? "has-active" : ""}`}
        data-chat-theme={normalizeChatTheme(user?.chatTheme)}
      >
        <aside className="chat-inbox" aria-label="Contacts and chats">
          <div className="chat-inbox-head">
            <div className="chat-inbox-title-row">
              <h1>Messages</h1>
              <Button
                type="button"
                size="sm"
                variant="tonal"
                onClick={() => {
                  setGroupOpen((v) => !v);
                  setSideTab("people");
                  if (!people.length) void loadPeople("");
                }}
              >
                {groupOpen ? "Cancel" : "New group"}
              </Button>
            </div>
            <label className="chat-search">
              <span className="chat-visually-hidden">Search</span>
              <input
                value={peopleQ}
                onChange={(e) => {
                  const v = e.target.value;
                  setPeopleQ(v);
                  if (sideTab === "people" || groupOpen) void loadPeople(v);
                }}
                placeholder="Search name or chat"
              />
            </label>
            {!groupOpen && (
              <div className="chat-side-tabs chat-side-tabs-3" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={sideTab === "people"}
                  className={sideTab === "people" ? "is-active" : ""}
                  onClick={() => switchSideTab("people")}
                >
                  People
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={sideTab === "requests"}
                  className={sideTab === "requests" ? "is-active" : ""}
                  onClick={() => switchSideTab("requests")}
                >
                  Requests
                  {incomingRequests.length > 0 && (
                    <span className="chat-unread chat-tab-count">
                      {incomingRequests.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={sideTab === "chats"}
                  className={sideTab === "chats" ? "is-active" : ""}
                  onClick={() => switchSideTab("chats")}
                >
                  Chats
                  {conversations.some((c) => c.unreadCount > 0) && (
                    <span className="chat-tab-dot" aria-hidden />
                  )}
                </button>
              </div>
            )}
          </div>

          {groupOpen && (
            <form className="chat-group-form" onSubmit={(e) => void createGroup(e)}>
              <TextField
                label="Group name"
                value={groupTitle}
                onChange={(e) => setGroupTitle(e.target.value)}
                placeholder="Family, Market friends…"
                maxLength={60}
              />
              <p className="chat-side-hint">Tap people below to add them, then create.</p>
              <Button
                type="submit"
                size="sm"
                variant="primary"
                disabled={picked.length < 1 || !groupTitle.trim()}
              >
                Create group ({picked.length})
              </Button>
            </form>
          )}

          <div
            className="chat-inbox-list"
            onTouchStart={onInboxTouchStart}
            onTouchEnd={onInboxTouchEnd}
          >
            <div
              key={groupOpen ? "group" : sideTab}
              className={`chat-inbox-pane is-slide-${tabSlide}`}
            >
            {loading && sideTab === "chats" ? (
              <div className="chat-loading">
                <Spinner label="Loading chats" />
              </div>
            ) : sideTab === "requests" && !groupOpen ? (
              incomingRequests.length === 0 ? (
                <p className="chat-side-empty">
                  No chat requests. When someone wants to message you, Accept or
                  Reject here.
                </p>
              ) : (
                incomingRequests.map((req) => {
                  const from = req.fromUser;
                  const name = from?.name || "Someone";
                  return (
                    <div key={req.id} className="chat-request-item">
                      <span className="chat-avatar" aria-hidden>
                        {name.charAt(0).toUpperCase()}
                      </span>
                      <span className="chat-inbox-text">
                        <strong>
                          <span className="chat-name">{name}</span>
                          {from && (
                            <span
                              className={`chat-role-tag role-${from.role || "citizen"}`}
                            >
                              {peerRole(from)}
                            </span>
                          )}
                        </strong>
                        <em>
                          {req.note?.trim() ||
                            (from ? placeLine(from) : null) ||
                            "Wants to chat with you"}
                        </em>
                      </span>
                      <div className="chat-request-actions">
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          disabled={requestBusyId === req.id}
                          onClick={() => void acceptRequest(req.id)}
                        >
                          Accept
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={requestBusyId === req.id}
                          onClick={() => void rejectRequest(req.id)}
                        >
                          Reject
                        </Button>
                      </div>
                    </div>
                  );
                })
              )
            ) : groupOpen || sideTab === "people" ? (
              busyPeople && !people.length ? (
                <div className="chat-loading">
                  <Spinner label="Loading people" />
                </div>
              ) : filteredPeople.length === 0 ? (
                <p className="chat-side-empty">
                  No people in your{" "}
                  {user?.chatPeopleScope === "district"
                    ? "district"
                    : user?.chatPeopleScope === "mandal"
                      ? "mandal"
                      : "village"}
                  . Change area under My profile → Chat privacy.
                </p>
              ) : (
                filteredPeople.map((p) => {
                  const selected = picked.includes(p.id);
                  const hasChat = directPeerIds.has(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`chat-inbox-item ${
                        groupOpen && selected ? "is-active" : ""
                      } ${openingId === p.id ? "is-opening" : ""}`}
                      disabled={!!openingId}
                      onClick={() => {
                        if (groupOpen) {
                          setPicked((prev) =>
                            selected
                              ? prev.filter((id) => id !== p.id)
                              : [...prev, p.id],
                          );
                          return;
                        }
                        void openDirect(p.id);
                      }}
                    >
                      <span className="chat-avatar" aria-hidden>
                        {p.name.charAt(0).toUpperCase()}
                      </span>
                      <span className="chat-inbox-text">
                        <strong>
                          <span className="chat-name">{p.name}</span>
                          <span className={`chat-role-tag role-${p.role || "citizen"}`}>
                            {peerRole(p)}
                          </span>
                        </strong>
                        <em>
                          {groupOpen
                            ? selected
                              ? "Selected for group"
                              : placeLine(p) || "Tap to add"
                            : [
                                placeLine(p),
                                hasChat ? "Open chat" : "Send request",
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                        </em>
                      </span>
                      {groupOpen ? (
                        <span className="chat-pick">{selected ? "✓" : "+"}</span>
                      ) : null}
                    </button>
                  );
                })
              )
            ) : filteredChats.length === 0 ? (
              <div className="chat-side-empty">
                <p>No chats yet.</p>
                  <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  onClick={() => switchSideTab("people")}
                >
                  Find people
                </Button>
              </div>
            ) : (
              filteredChats.map((c) => {
                const peer = chatPeer(c);
                const roleText =
                  c.type === "group" ? "Group" : peerRole(peer);
                return (
                  <button
                    key={c.id}
                    type="button"
                    className={`chat-inbox-item ${c.id === activeId ? "is-active" : ""}`}
                    onClick={() => setActiveId(c.id)}
                  >
                    <span className="chat-avatar" aria-hidden>
                      {c.title.charAt(0).toUpperCase()}
                    </span>
                    <span className="chat-inbox-text">
                      <strong>
                        <span className="chat-name">{c.title}</span>
                        <span
                          className={`chat-role-tag ${
                            c.type === "group"
                              ? "role-group"
                              : `role-${peer?.role || "citizen"}`
                          }`}
                        >
                          {roleText}
                        </span>
                      </strong>
                      <em>{c.lastMessage?.body || "No messages yet"}</em>
                    </span>
                    {c.unreadCount > 0 && (
                      <span className="chat-unread">{c.unreadCount}</span>
                    )}
                  </button>
                );
              })
            )}
            </div>
          </div>
        </aside>

        <section className="chat-thread" aria-label="Conversation">
          {!active ? (
            <div className="chat-thread-empty">
              <div className="chat-thread-empty-card">
                <span className="chat-avatar chat-avatar-lg" aria-hidden>
                  M
                </span>
                <h2>Pick someone to chat</h2>
                <p>Choose a person on the left — chat opens here.</p>
              </div>
            </div>
          ) : (
            <>
              <header className="chat-thread-head">
                <button
                  type="button"
                  className="chat-back"
                  onClick={() => setActiveId(null)}
                  aria-label="Back to chats"
                  title="Back"
                >
                  <IconChevronLeft size={22} />
                </button>
                <span className="chat-avatar" aria-hidden>
                  {active.title.charAt(0).toUpperCase()}
                </span>
                <div className="chat-thread-head-text">
                  <h2>
                    <span className="chat-name">{active.title}</span>
                    <span
                      className={`chat-role-tag ${
                        active.type === "group"
                          ? "role-group"
                          : `role-${peerForCall?.role || "citizen"}`
                      }`}
                    >
                      {active.type === "group"
                        ? "Group"
                        : peerRole(peerForCall as ChatPerson)}
                    </span>
                  </h2>
                  <p className="meta !mt-0">
                    {active.type === "group"
                      ? `${active.members.length} members`
                      : peerForCall
                        ? [
                            peerForCall.bio?.trim() || null,
                            placeLine(peerForCall as ChatPerson) || null,
                          ]
                            .filter(Boolean)
                            .join(" · ") || "Direct chat"
                        : "Direct chat"}
                  </p>
                </div>
                <div className="chat-thread-actions">
                  {peerForCall && (
                    <button
                      type="button"
                      className="chat-icon-btn"
                      disabled={!!callPeer}
                      aria-label="Video call"
                      title="Video call"
                      onClick={() =>
                        void beginCall(
                          { userId: peerForCall.id, name: peerForCall.name },
                          true,
                        )
                      }
                    >
                      <IconVideoCall size={20} />
                    </button>
                  )}
                  <div className="chat-menu-wrap">
                    <button
                      type="button"
                      className="chat-icon-btn"
                      aria-label="Chat menu"
                      aria-expanded={chatMenuOpen}
                      title="More"
                      onClick={() => setChatMenuOpen((o) => !o)}
                    >
                      <IconMoreVert size={20} />
                    </button>
                    {chatMenuOpen && (
                      <>
                        <button
                          type="button"
                          className="chat-menu-backdrop"
                          aria-label="Close menu"
                          onClick={() => setChatMenuOpen(false)}
                        />
                        <div className="chat-menu-popover" role="menu">
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setChatMenuOpen(false);
                              setClearConfirmOpen(true);
                            }}
                          >
                            Clear chat
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </header>

              <div className="chat-thread-body" ref={threadRef}>
                {messages.map((m) => {
                  const mine = m.senderId === user?.id;
                  const href = assetUrl(m.attachmentUrl);
                  if (m.attachmentKind === "call") {
                    const missed = m.attachmentName !== "ended";
                    return (
                      <div
                        key={m.id}
                        className={`chat-call-history ${missed ? "is-missed" : "is-ended"}`}
                      >
                        <span className="chat-call-history-icon" aria-hidden>
                          {missed ? "📞" : "📹"}
                        </span>
                        <span className="chat-call-history-text">
                          {missed ? "Missed video call" : "Video call"}
                        </span>
                        <time>
                          {new Date(m.createdAt).toLocaleTimeString(undefined, {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </time>
                      </div>
                    );
                  }
                  return (
                    <div
                      key={m.id}
                      className={`chat-bubble ${mine ? "is-mine" : ""} ${
                        m.deletedForEveryone ? "is-deleted" : ""
                      }`}
                    >
                      {!m.deletedForEveryone && (
                        <div className="chat-msg-menu-wrap">
                          <button
                            type="button"
                            className="chat-msg-menu-btn"
                            aria-label="Message options"
                            aria-expanded={msgMenuId === m.id}
                            onClick={() =>
                              setMsgMenuId((id) => (id === m.id ? null : m.id))
                            }
                          >
                            <IconMoreVert size={16} />
                          </button>
                          {msgMenuId === m.id && (
                            <>
                              <button
                                type="button"
                                className="chat-menu-backdrop"
                                aria-label="Close menu"
                                onClick={() => setMsgMenuId(null)}
                              />
                              <div
                                className={`chat-msg-menu ${mine ? "is-mine" : ""}`}
                                role="menu"
                              >
                                <button
                                  type="button"
                                  role="menuitem"
                                  disabled={deletingMsgId === m.id}
                                  onClick={() => void deleteMessage(m.id, "me")}
                                >
                                  Delete for me
                                </button>
                                {mine && (
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="is-danger"
                                    disabled={deletingMsgId === m.id}
                                    onClick={() => void deleteMessage(m.id, "everyone")}
                                  >
                                    Delete for everyone
                                  </button>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      )}
                      {!mine && active.type === "group" && !m.deletedForEveryone && (
                        <span className="chat-bubble-name">{m.senderName}</span>
                      )}
                      {m.deletedForEveryone ? (
                        <p className="chat-deleted-text">This message was deleted</p>
                      ) : m.viewOnce ? (
                        <>
                          <button
                            type="button"
                            className={`chat-view-once-card ${
                              m.viewOnceOpened ? "is-opened" : ""
                            } ${m.attachmentKind === "video" ? "is-video" : "is-photo"}`}
                            disabled={
                              Boolean(m.viewOnceOpened && m.senderId !== user?.id) ||
                              openingViewOnceId === m.id
                            }
                            onClick={() => void openViewOnce(m)}
                          >
                            <span className="chat-view-once-badge" aria-hidden>
                              ①
                            </span>
                            <strong>
                              {m.viewOnceOpened
                                ? "Opened"
                                : m.attachmentKind === "video"
                                  ? "View once video"
                                  : "View once photo"}
                            </strong>
                            <em>
                              {m.viewOnceOpened
                                ? mine
                                  ? "They opened it"
                                  : "Already viewed"
                                : openingViewOnceId === m.id
                                  ? "Opening…"
                                  : "Tap to open"}
                            </em>
                          </button>
                          {m.body ? <p>{m.body}</p> : null}
                        </>
                      ) : (
                        <>
                          {m.attachmentKind === "image" && href && (
                            <button
                              type="button"
                              className="chat-attach-media"
                              onClick={() =>
                                setAttachPreview({
                                  url: href,
                                  name: m.attachmentName || "Photo",
                                  kind: "image",
                                  mime: m.attachmentMime,
                                })
                              }
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={href} alt={m.attachmentName || "Photo"} />
                            </button>
                          )}
                          {m.attachmentKind === "video" && href && (
                            <button
                              type="button"
                              className="chat-attach-media chat-attach-video-btn"
                              onClick={() =>
                                setAttachPreview({
                                  url: href,
                                  name: m.attachmentName || "Video",
                                  kind: "video",
                                  mime: m.attachmentMime,
                                })
                              }
                            >
                              <video
                                src={href}
                                playsInline
                                muted
                                preload="metadata"
                              />
                              <span className="chat-attach-play" aria-hidden>
                                ▶
                              </span>
                            </button>
                          )}
                          {m.attachmentKind === "file" &&
                            href &&
                            (m.attachmentMime || "").startsWith("audio/") && (
                              <audio className="chat-voice-player" controls preload="metadata" src={href}>
                                Voice note
                              </audio>
                            )}
                          {m.attachmentKind === "file" &&
                            href &&
                            !(m.attachmentMime || "").startsWith("audio/") && (
                            <button
                              type="button"
                              className="chat-attach-file"
                              onClick={() =>
                                setAttachPreview({
                                  url: href,
                                  name: m.attachmentName || "File",
                                  kind: "file",
                                  mime: m.attachmentMime,
                                })
                              }
                            >
                              <span aria-hidden>📎</span>
                              <span>{m.attachmentName || "Open file"}</span>
                            </button>
                          )}
                          {m.body ? <p>{m.body}</p> : null}
                        </>
                      )}
                      <span className="chat-bubble-meta">
                        <time>
                          {new Date(m.createdAt).toLocaleTimeString(undefined, {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </time>
                        {mine && !m.deletedForEveryone && (
                          <span
                            className={`chat-ticks ${
                              m.status === "read"
                                ? "is-read"
                                : m.status === "delivered"
                                  ? "is-delivered"
                                  : "is-sent"
                            }`}
                            aria-label={
                              m.status === "read"
                                ? "Read"
                                : m.status === "delivered"
                                  ? "Delivered"
                                  : "Sent"
                            }
                            title={
                              m.status === "read"
                                ? "Read"
                                : m.status === "delivered"
                                  ? "Delivered"
                                  : "Sent"
                            }
                          >
                            {m.status === "sent" ? "✓" : "✓✓"}
                          </span>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>

              {pendingFile && (
                <div className="chat-pending">
                  {pendingPreview && pendingFile.type.startsWith("image/") ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={pendingPreview} alt="" className="chat-pending-thumb" />
                  ) : pendingPreview && pendingFile.type.startsWith("video/") ? (
                    <video src={pendingPreview} className="chat-pending-thumb" muted />
                  ) : (
                    <span className="chat-pending-file">📎 {pendingFile.name}</span>
                  )}
                  {(pendingFile.type.startsWith("image/") ||
                    pendingFile.type.startsWith("video/")) && (
                    <button
                      type="button"
                      className={`chat-view-once-toggle ${viewOnce ? "is-on" : ""}`}
                      aria-pressed={viewOnce}
                      title="View once"
                      onClick={() => setViewOnce((v) => !v)}
                    >
                      ① View once
                    </button>
                  )}
                  <button type="button" onClick={clearPendingFile} aria-label="Remove file">
                    ×
                  </button>
                </div>
              )}

              {emojiOpen && (
                <div className="chat-emoji-panel" role="listbox" aria-label="Emojis">
                  {CHAT_EMOJIS.map((emoji, i) => (
                    <button
                      key={`${emoji}-${i}`}
                      type="button"
                      className="chat-emoji-btn"
                      onClick={() => insertEmoji(emoji)}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              )}

              <form className="chat-send" onSubmit={(e) => void sendMessage(e)}>
                <input
                  ref={fileRef}
                  type="file"
                  className="chat-visually-hidden"
                  accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.csv,.zip,audio/*"
                  onChange={(e) => onPickFile(e.target.files?.[0] || null)}
                />
                <div className="chat-compose-field">
                  <button
                    type="button"
                    className={`chat-tool-btn ${emojiOpen ? "is-active" : ""}`}
                    aria-label="Emoji"
                    aria-pressed={emojiOpen}
                    onClick={() => setEmojiOpen((v) => !v)}
                  >
                    <IconEmoji size={20} />
                  </button>
                  <input
                    ref={draftRef}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={pendingFile ? "Add a caption…" : "Type a message"}
                    maxLength={2000}
                    disabled={!token}
                    onFocus={() => setEmojiOpen(false)}
                  />
                  <button
                    type="button"
                    className={`chat-tool-btn ${recording ? "is-recording" : ""}`}
                    aria-label={recording ? "Stop voice note" : "Record voice note"}
                    aria-pressed={recording}
                    disabled={uploading}
                    onClick={() => void toggleVoiceNote()}
                  >
                    {recording ? "■" : "🎙"}
                  </button>
                  <button
                    type="button"
                    className="chat-tool-btn"
                    aria-label="Attach file"
                    disabled={uploading}
                    onClick={() => fileRef.current?.click()}
                  >
                    <IconAttach size={20} />
                  </button>
                </div>
                <button
                  type="submit"
                  className="chat-send-btn"
                  disabled={sending || uploading || (!draft.trim() && !pendingFile)}
                  aria-label={uploading ? "Uploading" : "Send"}
                  title={uploading ? "Uploading…" : "Send"}
                >
                  <IconSend size={18} />
                </button>
              </form>
            </>
          )}
        </section>
      </div>

      {callPeer && (
        <div
          className="chat-call-screen is-active"
          role="dialog"
          aria-modal="true"
          aria-label="Video call"
        >
          <div className="chat-call-screen-inner is-active-inner">
            <p className="chat-call-screen-label">
              {callStatus || "Connecting…"}
            </p>
            <h2 className="chat-call-screen-name">{callPeer.name}</h2>
            <div className="chat-call-videos">
              <video ref={remoteVideoRef} className="chat-call-remote" playsInline autoPlay />
              <video
                ref={localVideoRef}
                className="chat-call-local"
                playsInline
                autoPlay
                muted
              />
            </div>
            <div className="chat-call-actions">
              <button
                type="button"
                className="chat-call-fab is-decline"
                onClick={() => endCallLocal("Call ended")}
                aria-label="End call"
              >
                <IconCallEnd size={28} />
                <span>End</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {attachPreview && (
        <div
          className="chat-preview-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Attachment preview"
          onClick={() => setAttachPreview(null)}
        >
          <div
            className="chat-preview-panel"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="chat-preview-head">
              <div className="chat-preview-title">
                <strong>{attachPreview.name}</strong>
                <em>
                  {attachPreview.kind === "image"
                    ? "Photo"
                    : attachPreview.kind === "video"
                      ? "Video"
                      : attachPreview.mime || "File"}
                </em>
              </div>
              <button
                type="button"
                className="chat-preview-close"
                aria-label="Close preview"
                onClick={() => setAttachPreview(null)}
              >
                ×
              </button>
            </header>

            <div className="chat-preview-body">
              {attachPreview.kind === "image" && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={attachPreview.url} alt={attachPreview.name} />
              )}
              {attachPreview.kind === "video" && (
                <video
                  src={attachPreview.url}
                  controls
                  playsInline
                  autoPlay
                />
              )}
              {attachPreview.kind === "file" &&
                (attachPreview.mime?.includes("pdf") ||
                attachPreview.name.toLowerCase().endsWith(".pdf") ? (
                  <iframe
                    title={attachPreview.name}
                    src={attachPreview.url}
                    className="chat-preview-frame"
                  />
                ) : attachPreview.mime?.startsWith("audio/") ? (
                  <audio src={attachPreview.url} controls className="chat-preview-audio" />
                ) : (
                  <div className="chat-preview-file-card">
                    <span aria-hidden>📎</span>
                    <p>{attachPreview.name}</p>
                    <em>Preview not available for this file type.</em>
                  </div>
                ))}
            </div>

            <footer className="chat-preview-actions">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setAttachPreview(null)}
              >
                Close
              </Button>
              <a
                href={attachPreview.url}
                download={attachPreview.name}
                className="chat-preview-download"
                target="_blank"
                rel="noreferrer"
              >
                Download
              </a>
            </footer>
          </div>
        </div>
      )}

      {clearConfirmOpen && active && (
        <div
          className="chat-preview-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Clear chat"
          onClick={() => !clearing && setClearConfirmOpen(false)}
        >
          <div
            className="chat-clear-panel"
            onClick={(e) => e.stopPropagation()}
          >
            <h3>Clear this chat?</h3>
            <p>
              Messages will be removed from your view only. {active.title} will
              still see the chat history.
            </p>
            <div className="chat-clear-actions">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={clearing}
                onClick={() => setClearConfirmOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                variant="primary"
                disabled={clearing}
                onClick={() => void clearChatHistory()}
              >
                {clearing ? "Clearing…" : "Clear chat"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
