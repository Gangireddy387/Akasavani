"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import type { Socket } from "socket.io-client";
import type { Job, LiveJoinRequest, LiveSession, Post } from "@/shared/types/models";
import { useAuth } from "@/shared/providers/AuthProvider";
import { canManageReporters } from "@/shared/utils/roles";
import { Button, Toast, type ToastTone } from "@/shared/components/ui";
import { connectRealtime, disconnectRealtime, getRealtime } from "@/shared/realtime/socket";
import { showBrowserNotification } from "@/shared/notifications/browserNotify";
import { t } from "@/shared/i18n/translations";
import { openHashOnSamePage } from "@/shared/utils/samePageHash";

type LiveStartedPayload = {
  postId: string;
  title: string;
  body?: string;
  type: string;
  hostId: string;
  hostName: string;
  district: string;
  createdAt: string;
  isOnAir: boolean;
};

type AlertItem = {
  id: string;
  tone: ToastTone;
  message: string;
  href?: string;
};

type RealtimeState = {
  connected: boolean;
  offline: boolean;
  socket: Socket | null;
};

const RealtimeContext = createContext<RealtimeState | null>(null);

/** Page loads and brief blips reconnect on their own; only a lasting drop deserves a banner. */
const RECONNECT_BANNER_DELAY_MS = 4000;

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { token, user, locale } = useAuth();
  const router = useRouter();
  const [connected, setConnected] = useState(false);
  const [offline, setOffline] = useState(false);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const isAdmin = canManageReporters(user);

  const pushAlert = useCallback(
    (tone: ToastTone, message: string, href?: string, notifyTitle?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setAlerts((prev) => [...prev.slice(-4), { id, tone, message, href }]);
      window.setTimeout(() => {
        setAlerts((prev) => prev.filter((a) => a.id !== id));
      }, 8000);
      showBrowserNotification({
        title: notifyTitle || "Akasavani",
        body: message,
        href,
        tag: id,
      });
    },
    [],
  );

  useEffect(() => {
    function syncOnline() {
      setOffline(typeof navigator !== "undefined" ? !navigator.onLine : false);
    }
    syncOnline();
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    return () => {
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
    };
  }, []);

  useEffect(() => {
    if (!token || !user) {
      disconnectRealtime();
      setConnected(false);
      return;
    }

    const socket = connectRealtime(token);

    function onConnect() {
      setConnected(true);
    }
    function onDisconnect() {
      setConnected(false);
    }
    function onReconnectAttempt() {
      setConnected(false);
    }
    function onAlertCreated(payload: { alert?: { title?: string; body?: string } }) {
      const alert = payload?.alert;
      if (!alert?.title) return;
      pushAlert(
        "warning",
        `Local alert: ${alert.title}`,
        "/app/alerts",
        "Local alert",
      );
      window.dispatchEvent(new CustomEvent("akasavani-alert-created", { detail: alert }));
    }
    function onNotificationNew(payload: {
      notification?: {
        id: string;
        title: string;
        body: string;
        href?: string;
        kind: string;
        readAt: string | null;
        createdAt: string;
      };
    }) {
      const n = payload?.notification;
      if (!n?.id) return;
      pushAlert("info", n.title, n.href, "Akasavani");
      window.dispatchEvent(new CustomEvent("akasavani-notification", { detail: n }));
    }
    function onJobPending(payload: { job?: Job & { posterName?: string } }) {
      if (!isAdmin || !payload?.job) return;
      const job = payload.job;
      pushAlert(
        "warning",
        `New job request: ${job.title} · ${job.company}${job.posterName ? ` · ${job.posterName}` : ""}`,
        "/app/admin#jobs",
        "Job approval",
      );
      window.dispatchEvent(new CustomEvent("akasavani-job-pending", { detail: job }));
    }
    function onJobStatus(payload: { job?: Job }) {
      if (!payload?.job) return;
      const job = payload.job;
      const tone: ToastTone =
        job.status === "approved" ? "success" : job.status === "rejected" ? "danger" : "info";
      pushAlert(tone, `Job ${job.status}: ${job.title}`, "/app/jobs", "Job update");
      window.dispatchEvent(new CustomEvent("akasavani-job-status", { detail: job }));
    }
    function onJobReviewed(payload: { job?: Job }) {
      if (!isAdmin || !payload?.job) return;
      window.dispatchEvent(new CustomEvent("akasavani-job-reviewed", { detail: payload.job }));
    }
    function onLivePending(payload: { session?: LiveSession }) {
      if (!isAdmin || !payload?.session) return;
      const s = payload.session;
      const kind = s.kind === "press_meet" ? "Press meet" : "Live";
      pushAlert(
        "warning",
        `${kind} request: ${s.title}${s.hostName ? ` · ${s.hostName}` : ""}`,
        "/app/admin#broadcasts",
        kind,
      );
      window.dispatchEvent(new CustomEvent("akasavani-live-pending", { detail: s }));
    }
    function onLiveStatus(payload: { session?: LiveSession }) {
      if (!payload?.session) return;
      const s = payload.session;
      const kind = s.kind === "press_meet" ? "Press meet" : "Live";
      const tone: ToastTone =
        s.status === "approved" || s.status === "live"
          ? "success"
          : s.status === "rejected"
            ? "danger"
            : "info";
      pushAlert(tone, `${kind} ${s.status}: ${s.title}`, "/app", kind);
      window.dispatchEvent(new CustomEvent("akasavani-live-status", { detail: s }));
    }
    function onLiveReviewed(payload: { session?: LiveSession }) {
      if (!isAdmin || !payload?.session) return;
      window.dispatchEvent(new CustomEvent("akasavani-live-reviewed", { detail: payload.session }));
    }
    function onLiveJoinRequest(payload: { request?: LiveJoinRequest }) {
      if (!payload?.request) return;
      const r = payload.request;
      pushAlert("warning", `Join request: ${r.requesterName || "Someone"} wants to join your live`);
      window.dispatchEvent(new CustomEvent("akasavani-live-join-request", { detail: r }));
    }
    function onLiveJoinStatus(payload: { request?: LiveJoinRequest }) {
      if (!payload?.request) return;
      const r = payload.request;
      const tone: ToastTone =
        r.status === "approved" ? "success" : r.status === "rejected" ? "danger" : "info";
      pushAlert(
        tone,
        r.status === "approved"
          ? "Host approved — allow camera to appear on the live"
          : r.status === "rejected"
            ? "Join request closed — live has ended or was declined"
            : `Join request ${r.status}`,
      );
      window.dispatchEvent(new CustomEvent("akasavani-live-join-status", { detail: r }));
    }
    function onLiveJoinUpdated(payload: { request?: LiveJoinRequest }) {
      if (!payload?.request) return;
      window.dispatchEvent(new CustomEvent("akasavani-live-join-updated", { detail: payload.request }));
    }
    const seenLiveStarts = new Set<string>();
    function onLiveStarted(payload: { live?: LiveStartedPayload }) {
      const live = payload?.live;
      if (!live?.postId) return;
      if (seenLiveStarts.has(live.postId)) return;
      seenLiveStarts.add(live.postId);
      window.setTimeout(() => seenLiveStarts.delete(live.postId), 15000);
      // Host already knows they went live — alert viewers only
      if (user && String(live.hostId) === String(user.id)) {
        window.dispatchEvent(new CustomEvent("akasavani-live-started", { detail: live }));
        return;
      }
      const kind = live.type === "press_meet" ? "Press meet" : "Live";
      const who = live.hostName || "A reporter";
      pushAlert(
        "danger",
        `● ${who} is live now — ${live.title || kind}. Tap to watch`,
        "/app",
      );
      window.dispatchEvent(new CustomEvent("akasavani-live-started", { detail: live }));
    }
    function onLiveEnded(payload: { live?: { postId: string; hostId: string } }) {
      if (!payload?.live?.postId) return;
      window.dispatchEvent(new CustomEvent("akasavani-live-ended", { detail: payload.live }));
    }
    function onPostCreated(payload: { post?: Post }) {
      if (!payload?.post?.id) return;
      window.dispatchEvent(new CustomEvent("akasavani-post-created", { detail: payload.post }));
    }
    function onPostUpdated(payload: { post?: Post }) {
      if (!payload?.post?.id) return;
      window.dispatchEvent(new CustomEvent("akasavani-post-updated", { detail: payload.post }));
    }
    function onPostDeleted(payload: { postId?: string }) {
      if (!payload?.postId) return;
      window.dispatchEvent(new CustomEvent("akasavani-post-deleted", { detail: { postId: payload.postId } }));
    }
    function onPostLiked(payload: {
      postId?: string;
      userId?: string;
      liked?: boolean;
      likeCount?: number;
      recentAppreciations?: Post["recentAppreciations"];
    }) {
      if (!payload?.postId) return;
      window.dispatchEvent(new CustomEvent("akasavani-post-liked", { detail: payload }));
    }
    function onPostCommented(payload: {
      postId?: string;
      comment?: { id: string; authorId: string; body: string; createdAt: string };
      commentCount?: number;
    }) {
      if (!payload?.postId || !payload.comment) return;
      window.dispatchEvent(new CustomEvent("akasavani-post-commented", { detail: payload }));
    }
    function onPostReported(payload: { postId?: string; reportCount?: number }) {
      if (!payload?.postId) return;
      window.dispatchEvent(new CustomEvent("akasavani-post-reported", { detail: payload }));
    }
    function onChatCall(payload: {
      action?: string;
      fromUserId?: string;
      fromName?: string;
      conversationId?: string;
    }) {
      const action = String(payload?.action || "");
      const fromUserId = String(payload?.fromUserId || "");
      if (!fromUserId || (user && fromUserId === String(user.id))) return;
      if (action === "invite") {
        window.dispatchEvent(
          new CustomEvent("akasavani-call-invite", { detail: payload }),
        );
        return;
      }
      if (action === "reject" || action === "end" || action === "cancel") {
        window.dispatchEvent(
          new CustomEvent("akasavani-call-ended", { detail: payload }),
        );
      }
    }

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("alert:created", onAlertCreated);
    socket.on("notification:new", onNotificationNew);
    socket.io.on("reconnect_attempt", onReconnectAttempt);
    socket.on("job:pending", onJobPending);
    socket.on("job:status", onJobStatus);
    socket.on("job:reviewed", onJobReviewed);
    socket.on("live:pending", onLivePending);
    socket.on("live:status", onLiveStatus);
    socket.on("live:reviewed", onLiveReviewed);
    socket.on("live:join-request", onLiveJoinRequest);
    socket.on("live:join-status", onLiveJoinStatus);
    socket.on("live:join-updated", onLiveJoinUpdated);
    socket.on("live:started", onLiveStarted);
    socket.on("live:ended", onLiveEnded);
    socket.on("post:created", onPostCreated);
    socket.on("post:updated", onPostUpdated);
    socket.on("post:deleted", onPostDeleted);
    socket.on("post:liked", onPostLiked);
    socket.on("post:commented", onPostCommented);
    socket.on("post:reported", onPostReported);
    socket.on("chat:call", onChatCall);
    if (socket.connected) setConnected(true);

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("alert:created", onAlertCreated);
      socket.off("notification:new", onNotificationNew);
      socket.io.off("reconnect_attempt", onReconnectAttempt);
      socket.off("job:pending", onJobPending);
      socket.off("job:status", onJobStatus);
      socket.off("job:reviewed", onJobReviewed);
      socket.off("live:pending", onLivePending);
      socket.off("live:status", onLiveStatus);
      socket.off("live:reviewed", onLiveReviewed);
      socket.off("live:join-request", onLiveJoinRequest);
      socket.off("live:join-status", onLiveJoinStatus);
      socket.off("live:join-updated", onLiveJoinUpdated);
      socket.off("live:started", onLiveStarted);
      socket.off("live:ended", onLiveEnded);
      socket.off("post:created", onPostCreated);
      socket.off("post:updated", onPostUpdated);
      socket.off("post:deleted", onPostDeleted);
      socket.off("post:liked", onPostLiked);
      socket.off("post:commented", onPostCommented);
      socket.off("post:reported", onPostReported);
      socket.off("chat:call", onChatCall);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- socket wiring keyed by user id
  }, [token, user?.id, isAdmin, pushAlert]);

  const value = useMemo(
    () => ({
      connected,
      offline,
      socket: getRealtime(),
    }),
    [connected, offline],
  );

  const wantsSocket = Boolean(token && user);
  const [disconnectStale, setDisconnectStale] = useState(false);
  useEffect(() => {
    setDisconnectStale(false);
    if (!wantsSocket || connected) return;
    const timer = window.setTimeout(() => setDisconnectStale(true), RECONNECT_BANNER_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [wantsSocket, connected]);

  const showNetBanner = offline || (wantsSocket && !connected && disconnectStale);

  return (
    <RealtimeContext.Provider value={value}>
      {children}
      {showNetBanner && (
        <div
          className={`network-banner ${offline ? "is-offline" : "is-reconnect"}`}
          role="status"
          aria-live="polite"
        >
          <span>
            {offline
              ? t(locale, "offlineBanner")
              : t(locale, "reconnectingBanner")}
          </span>
          {!offline && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                const s = getRealtime();
                if (s && !s.connected) s.connect();
              }}
            >
              {t(locale, "retry")}
            </Button>
          )}
        </div>
      )}
      <div className="realtime-alerts" aria-live="polite">
        {alerts.map((a) =>
          a.href ? (
            <button
              key={a.id}
              type="button"
              className="realtime-alert-btn"
              onClick={() => {
                setAlerts((prev) => prev.filter((x) => x.id !== a.id));
                if (!openHashOnSamePage(a.href!)) router.push(a.href!);
              }}
            >
              <Toast tone={a.tone} className="realtime-alert">
                {a.message}
              </Toast>
            </button>
          ) : (
            <Toast key={a.id} tone={a.tone} className="realtime-alert">
              {a.message}
            </Toast>
          ),
        )}
      </div>
    </RealtimeContext.Provider>
  );
}

export function useRealtime() {
  const ctx = useContext(RealtimeContext);
  if (!ctx) throw new Error("useRealtime must be used within RealtimeProvider");
  return ctx;
}
