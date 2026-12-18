"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, type NotificationItem } from "@/shared/services/api-client";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { useAuth } from "@/shared/providers/AuthProvider";
import { Button } from "@/shared/components/ui";

export function NotificationCenter() {
  const { token } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [busy, setBusy] = useState(false);

  const { data: notifyData, refetch: refetchNotifications } = useApiQuery(
    token ? `notifications:${token}` : null,
    () => api.notifications(token!),
    { enabled: Boolean(token), staleTime: 30_000 },
  );

  useEffect(() => {
    if (!notifyData) return;
    setItems(notifyData.notifications);
    setUnread(notifyData.unreadCount);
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
      setItems((prev) => [n, ...prev.filter((x) => x.id !== n.id)].slice(0, 60));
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
    if (n.href) router.push(n.href);
  }

  if (!token) return null;

  return (
    <div className="notify-center">
      <button
        type="button"
        className="notify-bell"
        aria-label="Notifications"
        aria-expanded={open}
        onClick={() => void openPanel()}
      >
        <span aria-hidden>🔔</span>
        {unread > 0 && <em>{unread > 9 ? "9+" : unread}</em>}
      </button>
      {open && (
        <div className="notify-panel" role="dialog" aria-label="Notifications">
          <div className="notify-panel-head">
            <strong>Notifications</strong>
            <Button type="button" size="sm" variant="ghost" disabled={busy || unread === 0} onClick={() => void markAll()}>
              Mark all read
            </Button>
          </div>
          {items.length === 0 ? (
            <p className="meta notify-empty">No notifications yet</p>
          ) : (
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
                      <em className="notify-kind">District digest</em>
                    ) : n.kind === "danger" ? (
                      <em className="notify-kind notify-kind--urgent">Urgent</em>
                    ) : null}
                    <strong>{n.title}</strong>
                    {n.body ? <span>{n.body}</span> : null}
                    <time>{new Date(n.createdAt).toLocaleString()}</time>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
