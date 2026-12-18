import { RefObject, useEffect, useState } from "react";
import { isHorizontalFeed } from "../utils/feedHelpers";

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
    if (!el) return;
    if (isHorizontalFeed()) {
      el.scrollBy({ left: dir * el.clientWidth, behavior: "smooth" });
      return;
    }
    el.scrollBy({ top: dir * el.clientHeight, behavior: "smooth" });
  }

  function scrollFeedToStart() {
    const el = feedRef.current;
    if (!el) return;
    el.scrollTo({ left: 0, top: 0, behavior: "smooth" });
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (composeOpen || liveSheetOpen) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowDown" || e.key === "PageDown" || e.key === "ArrowRight") {
        e.preventDefault();
        goSlide(1);
      } else if (e.key === "ArrowUp" || e.key === "PageUp" || e.key === "ArrowLeft") {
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
    let wheelLock = 0;
    function onWheel(e: WheelEvent) {
      if (!isHorizontalFeed()) return;
      if (composeOpen || liveSheetOpen) return;
      if (Math.abs(e.deltaY) < 8 && Math.abs(e.deltaX) < 8) return;
      e.preventDefault();
      const now = Date.now();
      if (now - wheelLock < 420) return;
      wheelLock = now;
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      goSlide(delta > 0 ? 1 : -1);
    }
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- goSlide uses latest slide state
  }, [composeOpen, liveSheetOpen, visibleCount]);

  useEffect(() => {
    const el = feedRef.current;
    if (!el) return;
    function syncFeedIndex() {
      const feed = feedRef.current;
      if (!feed) return;
      const total = Math.max(1, visibleCount);
      const horizontal = isHorizontalFeed();
      const size = horizontal ? feed.clientWidth : feed.clientHeight;
      const offset = horizontal ? feed.scrollLeft : feed.scrollTop;
      if (size <= 0) {
        setFeedIndex(0);
        return;
      }
      const next = Math.min(total - 1, Math.max(0, Math.round(offset / size)));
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