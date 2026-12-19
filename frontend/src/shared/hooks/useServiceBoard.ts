"use client";

import { useEffect, useState } from "react";

/** Shared loading / error / status state for Local Services boards. */
export function useServiceBoardState(initialLoading = true) {
  const [loading, setLoading] = useState(initialLoading);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  return { loading, setLoading, error, setError, status, setStatus };
}

/** Reload when the user's district (or similar scope key) changes. */
export function useServiceBoardDistrictScope(
  scopeKey: string | undefined,
  load: () => void | Promise<void>,
) {
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey]);
}

/** Open `?id=` deep links from WhatsApp shares and strip query params. */
export function useServiceBoardShareDeepLink<T extends { id: string }>(
  items: T[],
  loading: boolean,
  {
    onOpenId,
    setStatus,
    openedMessage,
  }: {
    onOpenId: (id: string) => void;
    setStatus?: (message: string) => void;
    openedMessage: string;
  },
) {
  useEffect(() => {
    if (loading || !items.length) return;
    const id = new URLSearchParams(window.location.search).get("id");
    if (!id) return;
    if (items.some((item) => item.id === id)) {
      onOpenId(id);
      setStatus?.(openedMessage);
      window.requestAnimationFrame(() => {
        document
          .querySelector(`[data-item-id="${CSS.escape(id)}"]`)
          ?.scrollIntoView({ block: "center", behavior: "smooth" });
      });
    }
    const params = new URLSearchParams(window.location.search);
    params.delete("id");
    params.delete("d");
    const next = params.toString();
    window.history.replaceState(
      null,
      "",
      next ? `${window.location.pathname}?${next}` : window.location.pathname,
    );
  }, [loading, items, onOpenId, setStatus, openedMessage]);
}