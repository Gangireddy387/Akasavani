"use client";

import "@/styles/07-chat.css";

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
import { useChatCall } from "@/shared/providers/ChatCallProvider";
import { Banner } from "@/shared/components/ui";
import { normalizeChatTheme } from "@/shared/chat/themes";
import { resolveMediaUrl as assetUrl } from "@/shared/utils/mediaUrl";
import { SIDE_TAB_ORDER, type SideTab } from "../constants";
import { previewLine } from "../utils/previewLine";
import { ChatInbox } from "../components/ChatInbox";
import { ChatThread } from "../components/ChatThread";
import { ChatCallScreen } from "../components/ChatCallScreen";
import { ChatAttachmentPreview } from "../components/ChatAttachmentPreview";
import { ChatClearConfirm } from "../components/ChatClearConfirm";
import { useChatVideoCall } from "../hooks/useChatVideoCall";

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

  const threadRef = useRef<HTMLDivElement>(null);
  const draftRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const { callPeer, callStatus, localVideoRef, remoteVideoRef, beginCall, endCallLocal } =
    useChatVideoCall({
      user,
      token,
      activeId,
      clearIncoming,
      setError,
      setActiveId,
    });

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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- socket wiring; endCallLocal intentionally omitted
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
        <ChatInbox
          sideTab={sideTab}
          tabSlide={tabSlide}
          peopleQ={peopleQ}
          setPeopleQ={setPeopleQ}
          groupOpen={groupOpen}
          setGroupOpen={setGroupOpen}
          groupTitle={groupTitle}
          setGroupTitle={setGroupTitle}
          picked={picked}
          setPicked={setPicked}
          loading={loading}
          busyPeople={busyPeople}
          people={people}
          filteredPeople={filteredPeople}
          filteredChats={filteredChats}
          conversations={conversations}
          incomingRequests={incomingRequests}
          activeId={activeId}
          openingId={openingId}
          requestBusyId={requestBusyId}
          directPeerIds={directPeerIds}
          user={user}
          onSwitchSideTab={switchSideTab}
          onLoadPeople={(q) => void loadPeople(q)}
          onInboxTouchStart={onInboxTouchStart}
          onInboxTouchEnd={onInboxTouchEnd}
          onCreateGroup={(e) => void createGroup(e)}
          onOpenDirect={(id) => void openDirect(id)}
          onAcceptRequest={(id) => void acceptRequest(id)}
          onRejectRequest={(id) => void rejectRequest(id)}
          onSelectConversation={setActiveId}
        />

        <ChatThread
          active={active}
          messages={messages}
          user={user}
          peerForCall={peerForCall}
          callPeer={callPeer}
          threadRef={threadRef}
          chatMenuOpen={chatMenuOpen}
          setChatMenuOpen={setChatMenuOpen}
          setClearConfirmOpen={setClearConfirmOpen}
          onBack={() => setActiveId(null)}
          onBeginCall={(peer, isCaller) => void beginCall(peer, isCaller)}
          msgMenuId={msgMenuId}
          setMsgMenuId={setMsgMenuId}
          deletingMsgId={deletingMsgId}
          openingViewOnceId={openingViewOnceId}
          onDeleteMessage={(id, scope) => void deleteMessage(id, scope)}
          onOpenViewOnce={(m) => void openViewOnce(m)}
          onAttachPreview={setAttachPreview}
          draft={draft}
          setDraft={setDraft}
          draftRef={draftRef}
          fileRef={fileRef}
          token={token}
          pendingFile={pendingFile}
          pendingPreview={pendingPreview}
          viewOnce={viewOnce}
          setViewOnce={setViewOnce}
          emojiOpen={emojiOpen}
          setEmojiOpen={setEmojiOpen}
          recording={recording}
          sending={sending}
          uploading={uploading}
          onPickFile={onPickFile}
          onClearPendingFile={clearPendingFile}
          onInsertEmoji={insertEmoji}
          onToggleVoiceNote={() => void toggleVoiceNote()}
          onSendMessage={(e) => void sendMessage(e)}
        />
      </div>

      {callPeer && (
        <ChatCallScreen
          callPeer={callPeer}
          callStatus={callStatus}
          localVideoRef={localVideoRef}
          remoteVideoRef={remoteVideoRef}
          onEndCall={() => endCallLocal("Call ended")}
        />
      )}

      {attachPreview && (
        <ChatAttachmentPreview
          attachPreview={attachPreview}
          onClose={() => setAttachPreview(null)}
        />
      )}

      {clearConfirmOpen && active && (
        <ChatClearConfirm
          active={active}
          clearing={clearing}
          onCancel={() => setClearConfirmOpen(false)}
          onConfirm={() => void clearChatHistory()}
        />
      )}
    </div>
  );
}