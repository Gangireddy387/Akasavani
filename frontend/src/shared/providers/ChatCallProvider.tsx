"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/shared/providers/AuthProvider";
import { getRealtime } from "@/shared/realtime/socket";
import { IconCallAccept, IconCallEnd } from "@/shared/components/NavIcons";
import {
  normalizeRingtone,
  playRingtoneOnce,
  ringtoneLoopMs,
} from "@/shared/chat/ringtones";
import { showBrowserNotification } from "@/shared/notifications/browserNotify";
import { t, tf } from "@/shared/i18n/translations";

export type IncomingChatCall = {
  fromUserId: string;
  fromName: string;
  conversationId?: string;
};

const PENDING_ACCEPT_KEY = "akasavani_pending_call_accept";

function stashPendingCallAccept(call: IncomingChatCall) {
  try {
    sessionStorage.setItem(PENDING_ACCEPT_KEY, JSON.stringify(call));
  } catch {
    /* ignore */
  }
}

export function takePendingCallAccept(): IncomingChatCall | null {
  try {
    const raw = sessionStorage.getItem(PENDING_ACCEPT_KEY);
    sessionStorage.removeItem(PENDING_ACCEPT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as IncomingChatCall;
    if (!parsed?.fromUserId) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Phone-like double-ring pattern */
type ChatCallState = {
  incoming: IncomingChatCall | null;
  clearIncoming: () => void;
  acceptIncoming: () => void;
  declineIncoming: () => void;
};

const ChatCallContext = createContext<ChatCallState | null>(null);

export function ChatCallProvider({ children }: { children: ReactNode }) {
  const { user, token, locale } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [incoming, setIncoming] = useState<IncomingChatCall | null>(null);
  const ringRef = useRef<AudioContext | null>(null);
  const ringTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!token) return;
    void import("@/shared/realtime/iceConfig").then((m) =>
      m.refreshIceConfiguration(token),
    );
  }, [token]);

  const stopRing = useCallback(() => {
    if (ringTimerRef.current) {
      window.clearInterval(ringTimerRef.current);
      ringTimerRef.current = null;
    }
    if (ringRef.current) {
      void ringRef.current.close().catch(() => undefined);
      ringRef.current = null;
    }
  }, []);

  const startRing = useCallback(() => {
    stopRing();
    const tone = normalizeRingtone(user?.chatRingtone);
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      ringRef.current = ctx;
      void ctx.resume().catch(() => undefined);
      playRingtoneOnce(ctx, tone);
      ringTimerRef.current = window.setInterval(() => {
        if (ringRef.current) playRingtoneOnce(ringRef.current, tone);
      }, ringtoneLoopMs(tone));
    } catch {
      /* autoplay / unsupported */
    }
  }, [stopRing, user?.chatRingtone]);

  const clearIncoming = useCallback(() => {
    stopRing();
    setIncoming(null);
  }, [stopRing]);

  const declineIncoming = useCallback(() => {
    const socket = getRealtime();
    if (socket && incoming) {
      socket.emit("chat:call", {
        action: "reject",
        toUserId: incoming.fromUserId,
        fromName: user?.name || t(locale, "userFallback"),
        conversationId: incoming.conversationId,
      });
    }
    stopRing();
    setIncoming(null);
  }, [incoming, stopRing, user?.name, locale]);

  const acceptIncoming = useCallback(() => {
    if (!incoming) return;
    const call = incoming;
    stopRing();
    setIncoming(null);
    stashPendingCallAccept(call);
    if (!pathname?.startsWith("/app/messages")) {
      router.push("/app/messages");
    } else {
      window.dispatchEvent(
        new CustomEvent("akasavani-call-accept", { detail: call }),
      );
    }
  }, [incoming, pathname, router, stopRing]);

  useEffect(() => {
    function onInvite(e: Event) {
      const detail = (e as CustomEvent<{
        fromUserId?: string;
        fromName?: string;
        conversationId?: string;
      }>).detail;
      const fromUserId = String(detail?.fromUserId || "");
      if (!fromUserId) return;
      if (user && fromUserId === String(user.id)) return;
      const fromName = detail?.fromName || t(locale, "caller");
      setIncoming({
        fromUserId,
        fromName,
        conversationId: detail?.conversationId
          ? String(detail.conversationId)
          : undefined,
      });
      startRing();
      showBrowserNotification({
        title: t(locale, "incomingVideoCall"),
        body: tf(locale, "callingYou", { name: fromName }),
        href: "/app/messages",
        tag: `call-${fromUserId}`,
        force: true,
      });
    }

    function onEnded(e: Event) {
      const detail = (e as CustomEvent<{ fromUserId?: string }>).detail;
      const fromUserId = String(detail?.fromUserId || "");
      setIncoming((prev) => {
        if (!prev) return prev;
        if (fromUserId && prev.fromUserId !== fromUserId) return prev;
        stopRing();
        return null;
      });
    }

    window.addEventListener("akasavani-call-invite", onInvite);
    window.addEventListener("akasavani-call-ended", onEnded);
    return () => {
      window.removeEventListener("akasavani-call-invite", onInvite);
      window.removeEventListener("akasavani-call-ended", onEnded);
      stopRing();
    };
  }, [startRing, stopRing, user, locale]);

  const value = useMemo(
    () => ({
      incoming,
      clearIncoming,
      acceptIncoming,
      declineIncoming,
    }),
    [incoming, clearIncoming, acceptIncoming, declineIncoming],
  );

  const initial = incoming?.fromName?.trim()?.charAt(0)?.toUpperCase() || "?";

  return (
    <ChatCallContext.Provider value={value}>
      {children}
      {incoming && (
        <div
          className="chat-call-screen is-incoming"
          role="dialog"
          aria-modal="true"
          aria-live="assertive"
          aria-label={t(locale, "incomingVideoCall")}
        >
          <div className="chat-call-screen-inner">
            <p className="chat-call-screen-label">{t(locale, "incomingVideoCall")}</p>
            <div className="chat-call-avatar-ring" aria-hidden>
              <span className="chat-call-avatar">{initial}</span>
            </div>
            <h2 className="chat-call-screen-name">{incoming.fromName}</h2>
            <p className="chat-call-screen-sub">{t(locale, "ringing")}</p>

            <div className="chat-call-actions">
              <button
                type="button"
                className="chat-call-fab is-decline"
                onClick={declineIncoming}
                aria-label={t(locale, "decline")}
              >
                <IconCallEnd size={28} />
                <span>{t(locale, "decline")}</span>
              </button>
              <button
                type="button"
                className="chat-call-fab is-accept"
                onClick={acceptIncoming}
                aria-label={t(locale, "accept")}
              >
                <IconCallAccept size={28} />
                <span>{t(locale, "accept")}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </ChatCallContext.Provider>
  );
}

export function useChatCall() {
  const ctx = useContext(ChatCallContext);
  if (!ctx) throw new Error("useChatCall must be used within ChatCallProvider");
  return ctx;
}
