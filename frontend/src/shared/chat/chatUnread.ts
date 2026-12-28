"use client";

import { useEffect, useState } from "react";
import { api } from "@/shared/services/api-client";
import { getRealtime } from "@/shared/realtime/socket";
import { playMessageAlert, unlockMessageSound } from "@/shared/chat/messageAlert";
import { showBrowserNotification } from "@/shared/notifications/browserNotify";
import { isLocale } from "@/shared/i18n/locales";
import { t } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";

function currentLocale(): Locale {
  try {
    const stored = localStorage.getItem("akasavani_locale");
    if (isLocale(stored)) return stored;
  } catch {
    /* ignore */
  }
  return "en";
}

const EVENT = "akasavani-chat-unread";

let unreadCount = 0;
let viewingChatId: string | null = null;
const seenMessageIds = new Set<string>();

export function getChatUnread() {
  return unreadCount;
}

export function setViewingChat(conversationId: string | null) {
  viewingChatId = conversationId;
}

export function notifyChatRead() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event("akasavani-chat-read"));
}

function publish(next: number) {
  unreadCount = Math.max(0, next);
  window.dispatchEvent(new CustomEvent(EVENT, { detail: unreadCount }));
}

export function useChatUnread(
  token: string | null,
  userId: string | null,
  connected: boolean,
) {
  const [count, setCount] = useState(unreadCount);

  useEffect(() => {
    function onCount(e: Event) {
      setCount(Number((e as CustomEvent<number>).detail) || 0);
    }
    window.addEventListener(EVENT, onCount);
    return () => window.removeEventListener(EVENT, onCount);
  }, []);

  useEffect(() => {
    if (!token || !userId) {
      publish(0);
      return;
    }

    let cancelled = false;
    async function refresh() {
      try {
        const data = await api.chatUnread(token!);
        if (!cancelled) publish(Number(data.unreadCount) || 0);
      } catch {
        /* keep the last count */
      }
    }

    function onMessage(payload: {
      message?: {
        id?: string;
        conversationId?: string;
        senderId?: string;
        senderName?: string;
        body?: string;
      };
    }) {
      const msg = payload?.message;
      if (!msg?.id || !msg.conversationId || msg.senderId === userId) return;
      if (seenMessageIds.has(msg.id)) return;
      seenMessageIds.add(msg.id);
      if (seenMessageIds.size > 80) {
        const first = seenMessageIds.values().next().value;
        if (first) seenMessageIds.delete(first);
      }

      const viewing =
        viewingChatId === msg.conversationId &&
        document.visibilityState === "visible" &&
        window.location.pathname.startsWith("/app/messages");
      if (viewing) {
        void refresh();
        return;
      }

      publish(unreadCount + 1);
      playMessageAlert();
      if (document.hidden) {
        showBrowserNotification({
          title: msg.senderName || "Akasavani",
          body: msg.body || t(currentLocale(), "newMessage"),
          tag: `chat-${msg.conversationId}`,
          href: `/app/messages?c=${encodeURIComponent(msg.conversationId)}`,
        });
      }
      void refresh();
    }

    function onRead() {
      void refresh();
    }

    function unlock() {
      unlockMessageSound();
    }

    void refresh();
    const socket = connected ? getRealtime() : null;
    socket?.on("chat:message", onMessage);
    socket?.on("chat:message-deleted", onRead);
    window.addEventListener("akasavani-chat-read", onRead);
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    document.addEventListener("visibilitychange", onRead);

    return () => {
      cancelled = true;
      socket?.off("chat:message", onMessage);
      socket?.off("chat:message-deleted", onRead);
      window.removeEventListener("akasavani-chat-read", onRead);
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      document.removeEventListener("visibilitychange", onRead);
    };
  }, [token, userId, connected]);

  return count;
}

export function useChatUnreadCount() {
  const [count, setCount] = useState(unreadCount);
  useEffect(() => {
    function onCount(e: Event) {
      setCount(Number((e as CustomEvent<number>).detail) || 0);
    }
    setCount(unreadCount);
    window.addEventListener(EVENT, onCount);
    return () => window.removeEventListener(EVENT, onCount);
  }, []);
  return count;
}
