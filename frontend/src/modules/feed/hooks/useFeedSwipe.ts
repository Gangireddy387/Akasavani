import { RefObject, useEffect, useRef, useState } from "react";
import { isMobileFeed } from "../utils/feedHelpers";

/** Areas that own their own scrolling or input; gestures there never move the feed. */
const OWN_SCROLL =
  ".compose-sheet, .confirm-sheet, .photo-viewer, .feed-side-sheet, .notify-panel, .live-sheet, .bottom-nav, [role='dialog'], [aria-modal='true'], input, textarea, select, [contenteditable='true']";

function wheelPixels(e: WheelEvent, page: number) {
  if (e.deltaMode === 1) return e.deltaY * 40;
  if (e.deltaMode === 2) return e.deltaY * page;
  return e.deltaY;
}

/** True when something between the target and the page can still scroll that way. */
function innerCanScroll(start: Element | null, dy: number) {
  for (let el = start; el && el !== document.body; el = el.parentElement) {
    if (!(el instanceof HTMLElement)) continue;
    if (el.scrollHeight <= el.clientHeight + 1) continue;
    const overflowY = getComputedStyle(el).overflowY;
    if (overflowY !== "auto" && overflowY !== "scroll" && overflowY !== "overlay") continue;
    if (dy > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 1) return true;
    if (dy < 0 && el.scrollTop > 0) return true;
  }
  return false;
}

export function useFeedSwipe(options: {
  feedRef: RefObject<HTMLDivElement | null>;
  composeOpen: boolean;
  liveSheetOpen: boolean;
  visibleCount: number;
}) {
  const { feedRef, composeOpen, liveSheetOpen, visibleCount } = options;
  const [feedIndex, setFeedIndex] = useState(0);
  const glide = useRef<{ target: number; raf: number | null }>({ target: 0, raf: null });

  function goSlide(dir: -1 | 1) {
    const el = feedRef.current;
    if (!el || !isMobileFeed()) return;
    el.scrollBy({ top: dir * el.clientHeight, behavior: "smooth" });
  }

  function scrollFeedToStart() {
    const el = feedRef.current;
    if (!el) return;
    stopGlide();
    el.scrollTo({ left: 0, top: 0, behavior: "smooth" });
  }

  function stopGlide() {
    const g = glide.current;
    if (g.raf != null) cancelAnimationFrame(g.raf);
    g.raf = null;
  }

  /** Eased scroll for the desktop grid; repeated calls extend the same glide. */
  function glideBy(delta: number) {
    const el = feedRef.current;
    if (!el) return;
    const g = glide.current;
    const max = Math.max(0, el.scrollHeight - el.clientHeight);
    const base = g.raf != null ? g.target : el.scrollTop;
    g.target = Math.max(0, Math.min(max, base + delta));
    if (g.raf != null) return;
    let last = -1;
    const step = () => {
      const feed = feedRef.current;
      if (!feed) {
        g.raf = null;
        return;
      }
      const cur = feed.scrollTop;
      const diff = g.target - cur;
      if (Math.abs(diff) < 1 || cur === last) {
        feed.scrollTop = g.target;
        g.raf = null;
        return;
      }
      last = cur;
      const move = diff * 0.2;
      feed.scrollTop = cur + (Math.abs(move) < 1 ? Math.sign(diff) : move);
      g.raf = requestAnimationFrame(step);
    };
    g.raf = requestAnimationFrame(step);
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (composeOpen || liveSheetOpen) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest(OWN_SCROLL)) return;
      if (isMobileFeed()) {
        if (e.key === "ArrowDown" || e.key === "PageDown") {
          e.preventDefault();
          goSlide(1);
        } else if (e.key === "ArrowUp" || e.key === "PageUp") {
          e.preventDefault();
          goSlide(-1);
        }
        return;
      }
      const feed = feedRef.current;
      // A focused feed already scrolls natively with the keyboard
      if (!feed || (target && feed.contains(target))) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const page = feed.clientHeight * 0.85;
      const delta =
        e.key === "ArrowDown"
          ? 90
          : e.key === "ArrowUp"
            ? -90
            : e.key === "PageDown" || (e.key === " " && !e.shiftKey)
              ? page
              : e.key === "PageUp" || (e.key === " " && e.shiftKey)
                ? -page
                : e.key === "End"
                  ? feed.scrollHeight
                  : e.key === "Home"
                    ? -feed.scrollHeight
                    : 0;
      if (!delta) return;
      if (e.key === " " && target?.closest("button, a, [role='button'], summary")) return;
      e.preventDefault();
      glideBy(delta);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- goSlide/glideBy only read refs
  }, [composeOpen, liveSheetOpen, visibleCount]);

  // Wheel and swipe anywhere on the feed screen (header, toolbar, side space) move the feed
  useEffect(() => {
    let wheelCooldownUntil = 0;
    let touch: { x: number; y: number; at: number } | null = null;

    function blocked(target: EventTarget | null) {
      if (composeOpen || liveSheetOpen) return true;
      const el = target instanceof Element ? target : null;
      const feed = feedRef.current;
      if (!feed || !el) return true;
      return feed.contains(el) || Boolean(el.closest(OWN_SCROLL));
    }

    function onWheel(e: WheelEvent) {
      const feed = feedRef.current;
      if (feed && e.target instanceof Node && feed.contains(e.target)) {
        // User is driving the feed directly; let native scrolling take over
        stopGlide();
        return;
      }
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      if (blocked(e.target) || !feed) return;
      const dy = wheelPixels(e, feed.clientHeight);
      if (!dy || innerCanScroll(e.target as Element, dy)) return;
      if (isMobileFeed()) {
        const now = performance.now();
        if (now < wheelCooldownUntil || Math.abs(dy) < 4) return;
        wheelCooldownUntil = now + 450;
        goSlide(dy > 0 ? 1 : -1);
        return;
      }
      glideBy(dy);
    }

    function onTouchStart(e: TouchEvent) {
      touch = null;
      if (!isMobileFeed() || e.touches.length !== 1 || blocked(e.target)) return;
      const t = e.touches[0];
      touch = { x: t.clientX, y: t.clientY, at: performance.now() };
    }

    function onTouchEnd(e: TouchEvent) {
      const start = touch;
      touch = null;
      if (!start) return;
      const t = e.changedTouches[0];
      if (!t) return;
      const dy = start.y - t.clientY;
      const dx = start.x - t.clientX;
      if (Math.abs(dy) < 48 || Math.abs(dy) < Math.abs(dx) * 1.3) return;
      if (performance.now() - start.at > 900) return;
      if (innerCanScroll(e.target as Element, dy)) return;
      goSlide(dy > 0 ? 1 : -1);
    }

    function onUserGrab(e: PointerEvent) {
      const feed = feedRef.current;
      if (feed && e.target instanceof Node && feed.contains(e.target)) stopGlide();
    }

    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("pointerdown", onUserGrab, { passive: true });
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("pointerdown", onUserGrab);
      stopGlide();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- goSlide/glideBy only read refs
  }, [composeOpen, liveSheetOpen]);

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
    // Commit the index once the snap settles; re-rendering mid-swipe stutters the animation
    const hasScrollEnd = "onscrollend" in el;
    let settleTimer: number | null = null;
    function onScroll() {
      if (settleTimer != null) window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(syncFeedIndex, hasScrollEnd ? 400 : 120);
    }
    function onScrollEnd() {
      if (settleTimer != null) window.clearTimeout(settleTimer);
      settleTimer = null;
      syncFeedIndex();
    }
    syncFeedIndex();
    el.addEventListener("scroll", onScroll, { passive: true });
    if (hasScrollEnd) el.addEventListener("scrollend", onScrollEnd);
    window.addEventListener("resize", syncFeedIndex);
    return () => {
      if (settleTimer != null) window.clearTimeout(settleTimer);
      el.removeEventListener("scroll", onScroll);
      if (hasScrollEnd) el.removeEventListener("scrollend", onScrollEnd);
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
