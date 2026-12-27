"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell } from "lucide-react";
import { api, type NotificationItem } from "@/shared/services/api-client";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { useAuth } from "@/shared/providers/AuthProvider";
import { Button } from "@/shared/components/ui";
import { t, tf } from "@/shared/i18n/translations";
import { openHashOnSamePage } from "@/shared/utils/samePageHash";
import { useChatUnreadCount } from "@/shared/chat/chatUnread";

export function NotificationCenter() {
  const { token, locale } = useAuth();
  const router = useRouter();
  const chatUnread = useChatUnreadCount();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const bellCount = unread + chatUnread;
  const [busy, setBusy] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const nextCursorRef = useRef<string | null>(null);
  const loadedExtraRef = useRef(false);

  const { data: notifyData, refetch: refetchNotifications } = useApiQuery(
    token ? `notifications:${token}` : null,
    () => api.notifications(token!),
    { enabled: Boolean(token), staleTime: 30_000 },
  );

  useEffect(() => {
    if (!notifyData) return;
    setUnread(notifyData.unreadCount);
    if (!loadedExtraRef.current) {
      setItems(notifyData.notifications);
      nextCursorRef.current = notifyData.nextCursor || null;
      setHasMore(Boolean(notifyData.hasMore && notifyData.nextCursor));
      return;
    }
    setItems((prev) => {
      const firstIds = new Set(notifyData.notifications.map((n) => n.id));
      return [
        ...notifyData.notifications,
        ...prev.filter((n) => !firstIds.has(n.id)),
      ];
    });
  }, [notifyData]);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      await refetchNotifications();
    } catch {
      /* ignore */
    }
  }, [token, refetchNotifications]);

  useEffect(() => {
    const timer = window.setInterval(() => void load(), 45000);
    function onNew(e: Event) {
      const n = (e as CustomEvent<NotificationItem>).detail;
      if (!n?.id) return;
      setItems((prev) => [n, ...prev.filter((x) => x.id !== n.id)]);
      setUnread((c) => c + 1);
    }
    window.addEventListener("akasavani-notification", onNew);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("akasavani-notification", onNew);
    };
  }, [load]);

  async function openPanel() {
    setOpen((v) => !v);
    if (!open) await load();
  }

  async function loadMore() {
    const cursor = nextCursorRef.current;
    if (!token || !cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const data = await api.notifications(
        token,
        `?cursor=${encodeURIComponent(cursor)}`,
      );
      loadedExtraRef.current = true;
      setItems((prev) => {
        const seen = new Set(prev.map((n) => n.id));
        return [...prev, ...data.notifications.filter((n) => !seen.has(n.id))];
      });
      nextCursorRef.current = data.nextCursor || null;
      setHasMore(Boolean(data.hasMore && data.nextCursor));
      setUnread(data.unreadCount);
    } catch {
      /* keep current list */
    } finally {
      setLoadingMore(false);
    }
  }

  async function markAll() {
    if (!token || busy) return;
    setBusy(true);
    try {
      await api.markAllNotificationsRead(token);
      setItems((prev) => prev.map((n) => ({ ...n, readAt: n.readAt || new Date().toISOString() })));
      setUnread(0);
    } finally {
      setBusy(false);
    }
  }

  async function openItem(n: NotificationItem) {
    if (token && !n.readAt) {
      void api.markNotificationRead(token, n.id);
      setItems((prev) =>
        prev.map((x) =>
          x.id === n.id ? { ...x, readAt: x.readAt || new Date().toISOString() } : x,
        ),
      );
      setUnread((c) => Math.max(0, c - 1));
    }
    setOpen(false);
    if (n.href && !openHashOnSamePage(n.href)) router.push(n.href);
  }

  if (!token) return null;

  return (
    <div className="notify-center">
      <button
        type="button"
        className="notify-bell"
        aria-label={
          bellCount > 0
            ? `${t(locale, "notifications")}, ${bellCount}`
            : t(locale, "notifications")
        }
        aria-expanded={open}
        onClick={() => void openPanel()}
      >
        <Bell aria-hidden size={22} strokeWidth={1.9} />
        {bellCount > 0 && <em>{bellCount > 9 ? "9+" : bellCount}</em>}
      </button>
      {open && (
        <div className="notify-panel" role="dialog" aria-label={t(locale, "notifications")}>
          <div className="notify-panel-head">
            <strong>{t(locale, "notifications")}</strong>
            <Button type="button" size="sm" variant="ghost" disabled={busy || unread === 0} onClick={() => void markAll()}>
              {t(locale, "markAllRead")}
            </Button>
          </div>
          {chatUnread > 0 ? (
            <button
              type="button"
              className="notify-item is-unread notify-chat"
              onClick={() => {
                setOpen(false);
                router.push("/app/messages");
              }}
            >
              <strong>{t(locale, "messages")}</strong>
              <span>
                {chatUnread === 1
                  ? t(locale, "unreadMessagesOne")
                  : tf(locale, "unreadMessages", { count: chatUnread })}
              </span>
            </button>
          ) : null}
          {items.length === 0 && chatUnread === 0 ? (
            <p className="meta notify-empty">{t(locale, "noNotifications")}</p>
          ) : items.length === 0 ? null : (
            <ul className="notify-list">
              {items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    className={`notify-item ${n.readAt ? "" : "is-unread"}${
                      n.kind === "digest" ? " is-digest" : ""
                    }`}
                    onClick={() => void openItem(n)}
                  >
                    {n.kind === "digest" ? (
                      <em className="notify-kind">{t(locale, "districtDigest")}</em>
                    ) : n.kind === "danger" ? (
                      <em className="notify-kind notify-kind--urgent">{t(locale, "urgent")}</em>
                    ) : null}
                    <strong>{n.title}</strong>
                    {n.body ? <span>{n.body}</span> : null}
                    <time>{new Date(n.createdAt).toLocaleString()}</time>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {hasMore && (
            <div className="load-more-bar">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={loadingMore}
                onClick={() => void loadMore()}
              >
                {loadingMore ? t(locale, "loading") : t(locale, "loadMore")}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
