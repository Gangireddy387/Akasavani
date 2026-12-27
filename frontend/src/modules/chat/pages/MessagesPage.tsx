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
import { t } from "@/shared/i18n/translations";
import { normalizeChatTheme } from "@/shared/chat/themes";
import { resolveMediaUrl as assetUrl } from "@/shared/utils/mediaUrl";
import { SIDE_TAB_ORDER, type SideTab } from "../constants";
import { previewLine } from "../utils/previewLine";
import { ChatInbox } from "../components/ChatInbox";
import { ChatThread } from "../components/ChatThread";
import { ChatCallScreen } from "../components/ChatCallScreen";
import { ChatAttachmentPreview } from "../components/ChatAttachmentPreview";
import { ChatClearConfirm } from "../components/ChatClearConfirm";
import { ChatGroupPanel } from "../components/ChatGroupPanel";
import { useChatVideoCall } from "../hooks/useChatVideoCall";
import { notifyChatRead, setViewingChat } from "@/shared/chat/chatUnread";

export default function MessagesPage() {
  const { token, user, locale } = useAuth();
  const { clearIncoming } = useChatCall();
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [hasMoreInbox, setHasMoreInbox] = useState(false);
  const [loadingMoreInbox, setLoadingMoreInbox] = useState(false);
  const nextInboxCursorRef = useRef<string | null>(null);
  const inboxSearchTimerRef = useRef<number | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const nextMessageCursorRef = useRef<string | null>(null);
  const loadingOlderRef = useRef(false);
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
  const [hasMorePeople, setHasMorePeople] = useState(false);
  const [loadingMorePeople, setLoadingMorePeople] = useState(false);
  const nextPeopleCursorRef = useRef<string | null>(null);
  const [groupOpen, setGroupOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [groupTitle, setGroupTitle] = useState("");
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [incomingRequests, setIncomingRequests] = useState<ChatRequest[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<ChatRequest[]>([]);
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
  const [groupInfoOpen, setGroupInfoOpen] = useState(false);
  const [groupBusy, setGroupBusy] = useState(false);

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
    locale,
  });

  useEffect(() => {
    const conversationId = new URLSearchParams(window.location.search).get("c");
    if (conversationId) setActiveId(conversationId);
  }, []);

  const active = useMemo(() => {
    const found = conversations.find((c) => c.id === activeId) || null;
    if (!found) return null;
    if (
      found.type === "direct" &&
      user &&
      !found.members.some((m) => m.id !== user.id)
    ) {
      return null;
    }
    return found;
  }, [conversations, activeId, user]);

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

  const filteredPeople = people;
  const filteredChats = conversations.filter(
    (c) => c.type !== "direct" || Boolean(user && c.members.some((m) => m.id !== user.id)),
  );

  async function loadInbox(opts?: { q?: string; more?: boolean; preferChats?: boolean }) {
    if (!token) return;
    const q = opts?.q ?? peopleQ;
    const more = Boolean(opts?.more);
    if (more) {
      if (!nextInboxCursorRef.current || loadingMoreInbox) return;
      setLoadingMoreInbox(true);
    } else {
      setLoading(true);
    }
    setError("");
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (more && nextInboxCursorRef.current) params.set("cursor", nextInboxCursorRef.current);
      const qs = params.toString();
      const data = await api.chatConversations(token, qs ? `?${qs}` : "");
      setConversations((prev) => {
        if (!more) return data.conversations;
        const seen = new Set(prev.map((c) => c.id));
        return [...prev, ...data.conversations.filter((c) => !seen.has(c.id))];
      });
      nextInboxCursorRef.current = data.nextCursor || null;
      setHasMoreInbox(Boolean(data.hasMore && data.nextCursor));
      if (!more && opts?.preferChats && data.conversations.length > 0) setSideTab("chats");
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoadChats"));
    } finally {
      setLoading(false);
      setLoadingMoreInbox(false);
    }
  }

  async function loadPeople(q = "", more = false) {
    if (!token) return;
    if (more) {
      if (!nextPeopleCursorRef.current || loadingMorePeople) return;
      setLoadingMorePeople(true);
    } else {
      setBusyPeople(true);
    }
    try {
      const extra =
        more && nextPeopleCursorRef.current
          ? `cursor=${encodeURIComponent(nextPeopleCursorRef.current)}`
          : "";
      const data = await api.chatPeople(token, q, extra);
      setPeople((prev) => {
        if (!more) return data.people;
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...data.people.filter((p) => !seen.has(p.id))];
      });
      nextPeopleCursorRef.current = data.nextCursor || null;
      setHasMorePeople(Boolean(data.hasMore && data.nextCursor));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoadPeople"));
    } finally {
      setBusyPeople(false);
      setLoadingMorePeople(false);
    }
  }

  async function ensureConversation(id: string) {
    if (!token || !id) return;
    if (conversations.some((c) => c.id === id)) return;
    try {
      const { conversation } = await api.chatConversation(token, id);
      if (
        conversation.type === "direct" &&
        user &&
        !conversation.members.some((m) => m.id !== user.id)
      ) {
        setConversations((current) => current.filter((c) => c.id !== id));
        setActiveId((current) => (current === id ? null : current));
        return;
      }
      setConversations((current) => [
        conversation,
        ...current.filter((c) => c.id !== conversation.id),
      ]);
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      if (message === "Chat not found" || message === "Not a member of this chat") {
        setConversations((current) => current.filter((c) => c.id !== id));
        setActiveId((current) => (current === id ? null : current));
      }
    }
  }

  async function loadRequests() {
    if (!token) return;
    try {
      const [incoming, outgoing] = await Promise.all([
        api.chatRequests(token),
        api.chatOutgoingRequests(token),
      ]);
      setIncomingRequests(incoming.requests);
      setOutgoingRequests(outgoing.requests);
    } catch {
      /* keep prior list */
    }
  }

  async function loadMessages(id: string) {
    if (!token) return;
    try {
      const data = await api.chatMessages(token, id);
      setMessages(data.messages);
      nextMessageCursorRef.current = data.nextCursor || null;
      setHasMoreMessages(Boolean(data.hasMore && data.nextCursor));
      setConversations((prev) =>
        prev.map((c) => (c.id === id ? { ...c, unreadCount: 0 } : c)),
      );
      notifyChatRead();
    } catch (err) {
      const message = err instanceof Error ? err.message : t(locale, "couldNotLoadMessages");
      if (message === "Chat not found" || message === "Not a member of this chat") {
        setConversations((prev) => prev.filter((c) => c.id !== id));
        setActiveId((current) => (current === id ? null : current));
      }
      setError(message);
    }
  }

  async function loadOlderMessages() {
    const cursor = nextMessageCursorRef.current;
    if (!token || !activeId || !cursor || loadingOlderRef.current) return;
    const el = threadRef.current;
    const prevHeight = el?.scrollHeight ?? 0;
    const prevTop = el?.scrollTop ?? 0;
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    try {
      const data = await api.chatMessages(
        token,
        activeId,
        `?cursor=${encodeURIComponent(cursor)}`,
      );
      setMessages((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        return [...data.messages.filter((m) => !seen.has(m.id)), ...prev];
      });
      nextMessageCursorRef.current = data.nextCursor || null;
      setHasMoreMessages(Boolean(data.hasMore && data.nextCursor));
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            if (el) el.scrollTop = el.scrollHeight - prevHeight + prevTop;
            resolve();
          });
        });
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoadMessages"));
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
    }
  }

  function onThreadScroll() {
    const el = threadRef.current;
    if (!el || el.scrollTop > 48) return;
    if (!hasMoreMessages || loadingOlderRef.current) return;
    void loadOlderMessages();
  }

  useEffect(() => {
    void loadInbox({ preferChats: true });
    void loadPeople("");
    void loadRequests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    setViewingChat(activeId);
    return () => setViewingChat(null);
  }, [activeId]);

  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      nextMessageCursorRef.current = null;
      setHasMoreMessages(false);
      return;
    }
    setHasMoreMessages(false);
    nextMessageCursorRef.current = null;
    void ensureConversation(activeId);
    void loadMessages(activeId);
    setEmojiOpen(false);
    setChatMenuOpen(false);
    setClearConfirmOpen(false);
    setGroupInfoOpen(false);
    setMsgMenuId(null);
    clearPendingFile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, token]);

  useEffect(() => {
    if (loadingOlderRef.current) return;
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
              body: previewLine(locale, msg),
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
        if (!prev.some((c) => c.id === msg.conversationId)) {
          void ensureConversation(msg.conversationId);
        }
        return next;
      });
      if (msg.conversationId === activeId) {
        setMessages((prev) =>
          prev.some((m) => m.id === msg.id) ? prev : [...prev, msg],
        );
        if (msg.senderId !== user!.id && token) {
          void api
            .chatMarkRead(token, msg.conversationId)
            .then(() => notifyChatRead())
            .catch(() => undefined);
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
      if (
        user &&
        (!c.members.some((m) => m.id === user.id) ||
          (c.type === "direct" && !c.members.some((m) => m.id !== user.id)))
      ) {
        setConversations((prev) => prev.filter((x) => x.id !== c.id));
        setActiveId((current) => (current === c.id ? null : current));
        return;
      }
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
        setOutgoingRequests((prev) => prev.filter((r) => r.id !== requestId));
      }
      if (payload?.status === "accepted" && payload.conversation?.id) {
        const c = payload.conversation;
        setConversations((prev) => [c, ...prev.filter((x) => x.id !== c.id)]);
        setInfoBanner(t(locale, "chatRequestAccepted"));
      }
      if (payload?.status === "rejected") {
        setInfoBanner(t(locale, "chatRequestDeclined"));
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
          endCallLocal(action === "reject" ? t(locale, "callDeclined") : t(locale, "callEnded"));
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
                  ? t(locale, "messageDeleted")
                  : t(locale, "messageDeletedMe"),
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
            lastMessage: { ...c.lastMessage, body: t(locale, "opened") },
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
      setError(t(locale, "fileTooLarge"));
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
      setError(t(locale, "micPermissionNeeded"));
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
        setInfoBanner(t(locale, "acceptChatRequestFirst"));
        return;
      }
      setInfoBanner(t(locale, "chatRequestSentWait"));
      setSideTab("requests");
      void loadRequests();
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotOpenChat"));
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
      setInfoBanner(t(locale, "chatRequestAccepted"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotAccept"));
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
      setError(err instanceof Error ? err.message : t(locale, "couldNotReject"));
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
        groupTitle.trim() || t(locale, "groupChatDefault"),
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
      setError(err instanceof Error ? err.message : t(locale, "couldNotCreateGroup"));
    }
  }

  async function clearChatHistory() {
    if (!token || !activeId || clearing) return;
    setClearing(true);
    setError("");
    try {
      const { conversation } = await api.chatClearHistory(token, activeId);
      setMessages([]);
      nextMessageCursorRef.current = null;
      setHasMoreMessages(false);
      setConversations((prev) =>
        prev.map((c) => (c.id === conversation.id ? conversation : c)),
      );
      setClearConfirmOpen(false);
      setChatMenuOpen(false);
      notifyChatRead();
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotClearChat"));
    } finally {
      setClearing(false);
    }
  }

  function applyGroupConversation(conversation: ChatConversation) {
    setConversations((prev) => [
      conversation,
      ...prev.filter((c) => c.id !== conversation.id),
    ]);
  }

  async function renameActiveGroup(title: string) {
    if (!token || !active || active.type !== "group" || groupBusy) return;
    setGroupBusy(true);
    setError("");
    try {
      const { conversation } = await api.chatRenameGroup(token, active.id, title);
      applyGroupConversation(conversation);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotUpdateGroup"));
    } finally {
      setGroupBusy(false);
    }
  }

  async function addActiveGroupMembers(memberIds: string[]) {
    if (!token || !active || active.type !== "group" || groupBusy) return;
    setGroupBusy(true);
    setError("");
    try {
      const { conversation } = await api.chatAddGroupMembers(token, active.id, memberIds);
      applyGroupConversation(conversation);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotAddMembers"));
    } finally {
      setGroupBusy(false);
    }
  }

  async function removeActiveGroupMember(userId: string) {
    if (!token || !active || active.type !== "group" || groupBusy) return;
    setGroupBusy(true);
    setError("");
    try {
      const result = await api.chatRemoveGroupMember(token, active.id, userId);
      if (result.conversation) applyGroupConversation(result.conversation);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotRemoveMember"));
    } finally {
      setGroupBusy(false);
    }
  }

  async function leaveActiveGroup() {
    if (!token || !user || !active || active.type !== "group" || groupBusy) return;
    setGroupBusy(true);
    setError("");
    try {
      await api.chatRemoveGroupMember(token, active.id, user.id);
      setConversations((prev) => prev.filter((c) => c.id !== active.id));
      setActiveId(null);
      setGroupInfoOpen(false);
      setInfoBanner(t(locale, "youLeftGroup"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLeaveGroup"));
    } finally {
      setGroupBusy(false);
    }
  }

  async function openViewOnce(m: ChatMessage) {
    if (!token || !activeId || !m.viewOnce || openingViewOnceId) return;
    if (m.viewOnceOpened && m.senderId !== user?.id) {
      setError(t(locale, "viewOnceAlreadyOpened"));
      return;
    }
    // Sender can open their own from attachmentUrl already on the message
    if (m.senderId === user?.id && m.attachmentUrl) {
      setAttachPreview({
        url: assetUrl(m.attachmentUrl),
        name: m.attachmentName || (m.attachmentKind === "video" ? t(locale, "video") : t(locale, "photo")),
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
        setError(t(locale, "viewOnceAlreadyOpened"));
        return;
      }
      setAttachPreview({
        url: assetUrl(opened.attachmentUrl),
        name:
          opened.attachmentName ||
          (opened.attachmentKind === "video" ? t(locale, "video") : t(locale, "photo")),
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
      setError(err instanceof Error ? err.message : t(locale, "couldNotOpenViewOnce"));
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
                  ? t(locale, "messageDeleted")
                  : t(locale, "messageDeletedMe"),
            },
          };
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotDeleteMessage"));
    } finally {
      setDeletingMsgId(null);
    }
  }

  async function reportMessage(messageId: string) {
    if (!token || !activeId) return;
    setMsgMenuId(null);
    setError("");
    try {
      await api.chatReportMessage(token, activeId, messageId, "spam");
      setInfoBanner(t(locale, "messageReported"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotReportMessage"));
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
                  body: previewLine(locale, message),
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
      const message = err instanceof Error ? err.message : t(locale, "couldNotSend");
      if (activeId && (message === "Chat not found" || message === "Not a member of this chat")) {
        setConversations((prev) => prev.filter((c) => c.id !== activeId));
        setActiveId(null);
      }
      setError(message);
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
    if (next === "chats") void loadInbox({ q: peopleQ });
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
        <Banner tone="danger" size="sm" title={t(locale, "messages")}>
          {error}
        </Banner>
      )}
      {infoBanner && (
        <Banner tone="info" size="sm" title={t(locale, "chatRequest")}>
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
          hasMoreInbox={hasMoreInbox}
          loadingMoreInbox={loadingMoreInbox}
          hasMorePeople={hasMorePeople}
          loadingMorePeople={loadingMorePeople}
          incomingRequests={incomingRequests}
          outgoingRequests={outgoingRequests}
          activeId={activeId}
          openingId={openingId}
          requestBusyId={requestBusyId}
          directPeerIds={directPeerIds}
          user={user}
          locale={locale}
          onSwitchSideTab={switchSideTab}
          onLoadPeople={(q) => void loadPeople(q)}
          onLoadInbox={(q) => {
            if (inboxSearchTimerRef.current) window.clearTimeout(inboxSearchTimerRef.current);
            inboxSearchTimerRef.current = window.setTimeout(() => {
              void loadInbox({ q });
            }, 220);
          }}
          onLoadMoreInbox={() => void loadInbox({ more: true })}
          onLoadMorePeople={() => void loadPeople(peopleQ, true)}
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
          hasMoreMessages={hasMoreMessages}
          loadingOlder={loadingOlder}
          onLoadOlder={() => void loadOlderMessages()}
          onThreadScroll={onThreadScroll}
          user={user}
          peerForCall={peerForCall}
          callPeer={callPeer}
          threadRef={threadRef}
          chatMenuOpen={chatMenuOpen}
          setChatMenuOpen={setChatMenuOpen}
          setClearConfirmOpen={setClearConfirmOpen}
          onOpenGroupInfo={() => {
            setGroupInfoOpen(true);
            if (!people.length) void loadPeople(peopleQ);
          }}
          onBack={() => setActiveId(null)}
          onBeginCall={(peer, isCaller) => void beginCall(peer, isCaller)}
          msgMenuId={msgMenuId}
          setMsgMenuId={setMsgMenuId}
          deletingMsgId={deletingMsgId}
          openingViewOnceId={openingViewOnceId}
          onDeleteMessage={(id, scope) => void deleteMessage(id, scope)}
          onReportMessage={(id) => void reportMessage(id)}
          onOpenViewOnce={(m) => void openViewOnce(m)}
          onAttachPreview={setAttachPreview}
          draft={draft}
          setDraft={setDraft}
          draftRef={draftRef}
          fileRef={fileRef}
          token={token}
          locale={locale}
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
          locale={locale}
          callPeer={callPeer}
          callStatus={callStatus}
          localVideoRef={localVideoRef}
          remoteVideoRef={remoteVideoRef}
          onEndCall={() => endCallLocal(t(locale, "callEnded"))}
        />
      )}

      {attachPreview && (
        <ChatAttachmentPreview
          locale={locale}
          attachPreview={attachPreview}
          onClose={() => setAttachPreview(null)}
        />
      )}

      {clearConfirmOpen && active && (
        <ChatClearConfirm
          locale={locale}
          active={active}
          clearing={clearing}
          onCancel={() => setClearConfirmOpen(false)}
          onConfirm={() => void clearChatHistory()}
        />
      )}

      {groupInfoOpen && active?.type === "group" && user && (
        <ChatGroupPanel
          locale={locale}
          userId={user.id}
          conversation={active}
          people={people}
          busy={groupBusy}
          onClose={() => setGroupInfoOpen(false)}
          onRename={(title) => void renameActiveGroup(title)}
          onAddMembers={(ids) => void addActiveGroupMembers(ids)}
          onRemoveMember={(id) => void removeActiveGroupMember(id)}
          onLeave={() => void leaveActiveGroup()}
        />
      )}
    </div>
  );
}