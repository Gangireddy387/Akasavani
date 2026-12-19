import { RefObject, useEffect, useState } from "react";
import { isMobileFeed } from "../utils/feedHelpers";

export function useFeedSwipe(options: {
  feedRef: RefObject<HTMLDivElement | null>;
  composeOpen: boolean;
  liveSheetOpen: boolean;
  visibleCount: number;
}) {
  const { feedRef, composeOpen, liveSheetOpen, visibleCount } = options;
  const [feedIndex, setFeedIndex] = useState(0);

  function goSlide(dir: -1 | 1) {
    const el = feedRef.current;
    if (!el || !isMobileFeed()) return;
    el.scrollBy({ top: dir * el.clientHeight, behavior: "smooth" });
  }

  function scrollFeedToStart() {
    const el = feedRef.current;
    if (!el) return;
    el.scrollTo({ left: 0, top: 0, behavior: "smooth" });
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!isMobileFeed()) return;
      if (composeOpen || liveSheetOpen) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowDown" || e.key === "PageDown") {
        e.preventDefault();
        goSlide(1);
      } else if (e.key === "ArrowUp" || e.key === "PageUp") {
        e.preventDefault();
        goSlide(-1);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- goSlide uses latest slide state
  }, [composeOpen, liveSheetOpen, visibleCount]);

  useEffect(() => {
    const el = feedRef.current;
    if (!el) return;
    function syncFeedIndex() {
      const feed = feedRef.current;
      if (!feed) return;
      if (!isMobileFeed()) {
        setFeedIndex(0);
        return;
      }
      const total = Math.max(1, visibleCount);
      const size = feed.clientHeight;
      if (size <= 0) {
        setFeedIndex(0);
        return;
      }
      const next = Math.min(total - 1, Math.max(0, Math.round(feed.scrollTop / size)));
      setFeedIndex(next);
    }
    syncFeedIndex();
    el.addEventListener("scroll", syncFeedIndex, { passive: true });
    window.addEventListener("resize", syncFeedIndex);
    return () => {
      el.removeEventListener("scroll", syncFeedIndex);
      window.removeEventListener("resize", syncFeedIndex);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- feedRef is a stable ref object
  }, [visibleCount]);

  useEffect(() => {
    setFeedIndex((prev) => {
      if (!visibleCount) return 0;
      return Math.min(prev, visibleCount - 1);
    });
  }, [visibleCount]);

  return { feedIndex, setFeedIndex, goSlide, scrollFeedToStart };
}
