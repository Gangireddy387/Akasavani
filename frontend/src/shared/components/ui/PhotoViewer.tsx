"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import { createPortal } from "react-dom";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t, tf } from "@/shared/i18n/translations";
import { isAllowedMediaUrl, resolveMediaUrl } from "@/shared/utils/mediaUrl";

const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;
const SWIPE_PX = 60;
const CLOSE_DRAG_PX = 110;

type Gesture =
  | { mode: "swipe"; x: number; y: number; moved: boolean }
  | { mode: "pan"; x: number; y: number; tx: number; ty: number; moved: boolean }
  | { mode: "pinch"; dist: number; scale: number };

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

function pointerDistance(points: Map<number, { x: number; y: number }>) {
  const [a, b] = [...points.values()];
  return Math.hypot(a.x - b.x, a.y - b.y) || 1;
}

/** Full-screen photo preview with swipe, pinch / double-tap zoom and back-button close. */
export function PhotoViewer({
  urls,
  index,
  onIndexChange,
  onClose,
  caption,
}: {
  urls: string[];
  /** Open photo, or null when closed. */
  index: number | null;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  caption?: string;
}) {
  const { locale } = useAuth();
  const list = urls.map((u) => resolveMediaUrl(u)).filter((u) => u && isAllowedMediaUrl(u));
  const total = list.length;
  const open = index !== null && total > 0;
  const current = open ? clamp(index, 0, total - 1) : 0;

  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [drag, setDrag] = useState({ x: 0, y: 0 });
  const [gesturing, setGesturing] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<Gesture | null>(null);
  const lastTap = useRef(0);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const resetZoom = useCallback(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setDrag({ x: 0, y: 0 });
  }, []);

  const go = useCallback(
    (step: number) => {
      if (total < 2) return;
      onIndexChange((current + step + total) % total);
    },
    [current, onIndexChange, total],
  );

  useEffect(() => {
    resetZoom();
  }, [current, resetZoom]);

  // Lock page scroll and keep focus inside while open
  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeBtnRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.();
    };
  }, [open]);

  // Android / browser back closes the viewer instead of leaving the page
  const historyPushed = useRef(false);
  useEffect(() => {
    if (!open) {
      if (historyPushed.current) {
        historyPushed.current = false;
        if (window.history.state?.akasavaniPhotoViewer) window.history.back();
      }
      return;
    }
    if (!historyPushed.current) {
      historyPushed.current = true;
      window.history.pushState({ ...window.history.state, akasavaniPhotoViewer: true }, "");
    }
    const onPop = () => {
      historyPushed.current = false;
      onCloseRef.current();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onCloseRef.current();
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "ArrowRight") go(1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, open]);

  // Warm the neighbours so swiping feels instant
  useEffect(() => {
    if (!open || total < 2) return;
    for (const i of [current - 1, current + 1]) {
      const img = new window.Image();
      img.src = list[(i + total) % total];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- list derives from urls
  }, [current, open, total, urls]);

  function zoomAt(nextScale: number, clientX: number, clientY: number) {
    const box = stageRef.current?.getBoundingClientRect();
    const s = clamp(nextScale, 1, MAX_SCALE);
    if (!box || s === 1) {
      resetZoom();
      return;
    }
    const cx = clientX - (box.left + box.width / 2);
    const cy = clientY - (box.top + box.height / 2);
    setScale(s);
    setOffset({ x: -cx * (s - 1), y: -cy * (s - 1) });
  }

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest("button")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setGesturing(true);
    if (pointers.current.size === 2) {
      gesture.current = { mode: "pinch", dist: pointerDistance(pointers.current), scale };
    } else if (pointers.current.size === 1) {
      gesture.current =
        scale > 1
          ? { mode: "pan", x: e.clientX, y: e.clientY, tx: offset.x, ty: offset.y, moved: false }
          : { mode: "swipe", x: e.clientX, y: e.clientY, moved: false };
    }
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (!g) return;
    if (g.mode === "pinch" && pointers.current.size >= 2) {
      const next = clamp((g.scale * pointerDistance(pointers.current)) / g.dist, 1, MAX_SCALE);
      setScale(next);
      if (next === 1) setOffset({ x: 0, y: 0 });
    } else if (g.mode === "pan") {
      const dx = e.clientX - g.x;
      const dy = e.clientY - g.y;
      if (Math.abs(dx) + Math.abs(dy) > 6) g.moved = true;
      const box = stageRef.current?.getBoundingClientRect();
      const limX = box ? (box.width * (scale - 1)) / 2 : Infinity;
      const limY = box ? (box.height * (scale - 1)) / 2 : Infinity;
      setOffset({ x: clamp(g.tx + dx, -limX, limX), y: clamp(g.ty + dy, -limY, limY) });
    } else if (g.mode === "swipe") {
      const dx = e.clientX - g.x;
      const dy = e.clientY - g.y;
      if (Math.abs(dx) + Math.abs(dy) > 6) g.moved = true;
      setDrag(Math.abs(dx) > Math.abs(dy) ? { x: dx, y: 0 } : { x: 0, y: Math.max(0, dy) });
    }
  }

  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.delete(e.pointerId);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const g = gesture.current;

    if (g?.mode === "pinch") {
      const rest = [...pointers.current.values()][0];
      gesture.current =
        rest && scale > 1
          ? { mode: "pan", x: rest.x, y: rest.y, tx: offset.x, ty: offset.y, moved: true }
          : null;
      if (!pointers.current.size) setGesturing(false);
      return;
    }

    gesture.current = null;
    setGesturing(false);
    const moved = g && "moved" in g ? g.moved : true;

    if (g?.mode === "swipe" && moved) {
      if (Math.abs(drag.x) > SWIPE_PX) go(drag.x < 0 ? 1 : -1);
      else if (drag.y > CLOSE_DRAG_PX) onCloseRef.current();
      setDrag({ x: 0, y: 0 });
      return;
    }
    setDrag({ x: 0, y: 0 });

    if (!moved) {
      const now = Date.now();
      if (now - lastTap.current < 300) {
        lastTap.current = 0;
        zoomAt(scale > 1 ? 1 : DOUBLE_TAP_SCALE, e.clientX, e.clientY);
      } else {
        lastTap.current = now;
      }
    }
  }

  function onWheel(e: ReactWheelEvent<HTMLDivElement>) {
    zoomAt(scale * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY);
  }

  if (!open || typeof document === "undefined") return null;

  const backdropFade = drag.y ? clamp(1 - drag.y / 420, 0.35, 1) : 1;
  const transform = `translate3d(${offset.x + drag.x}px, ${offset.y + drag.y}px, 0) scale(${scale})`;

  return createPortal(
    <div
      className="photo-viewer"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, "photoViewer")}
      style={{ backgroundColor: `rgba(4, 10, 12, ${0.94 * backdropFade})` }}
    >
      <div className="photo-viewer-top">
        <span className="photo-viewer-count">
          {total > 1 ? tf(locale, "photoCount", { n: current + 1, total }) : ""}
        </span>
        <button
          ref={closeBtnRef}
          type="button"
          className="photo-viewer-btn photo-viewer-close"
          onClick={onClose}
          aria-label={t(locale, "close")}
        >
          ×
        </button>
      </div>

      <div
        ref={stageRef}
        className={`photo-viewer-stage ${scale > 1 ? "is-zoomed" : ""}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={list[current]}
          src={list[current]}
          alt={caption || tf(locale, "photoN", { n: current + 1 })}
          className="photo-viewer-img"
          draggable={false}
          style={{ transform, transition: gesturing ? "none" : "transform 0.22s ease" }}
        />
        {total > 1 && (
          <>
            <button
              type="button"
              className="photo-viewer-btn photo-viewer-nav is-prev"
              onClick={() => go(-1)}
              aria-label={t(locale, "previousPhoto")}
            >
              ‹
            </button>
            <button
              type="button"
              className="photo-viewer-btn photo-viewer-nav is-next"
              onClick={() => go(1)}
              aria-label={t(locale, "nextPhoto")}
            >
              ›
            </button>
          </>
        )}
      </div>

      <div className="photo-viewer-bottom">
        {caption ? <p className="photo-viewer-caption">{caption}</p> : null}
        {total > 1 && (
          <div className="photo-viewer-thumbs">
            {list.map((url, i) => (
              <button
                key={`${url}-${i}`}
                type="button"
                className={`photo-viewer-thumb ${i === current ? "is-active" : ""}`}
                onClick={() => onIndexChange(i)}
                aria-label={tf(locale, "viewPhotoN", { n: i + 1 })}
                aria-current={i === current}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt="" draggable={false} />
              </button>
            ))}
          </div>
        )}
        <p className="photo-viewer-hint">{t(locale, "photoViewerHint")}</p>
      </div>
    </div>,
    document.body,
  );
}
