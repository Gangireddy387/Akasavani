"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { Button } from "./Button";
import { SafeImage } from "./SafeImage";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t, tf } from "@/shared/i18n/translations";
import { isLocale } from "@/shared/i18n/locales";
import type { Locale } from "@/shared/types/models";

type MediaFit = "cover" | "contain";

export type PhotoShape = "square" | "portrait" | "wide" | "original";

const SHAPES: Record<Exclude<PhotoShape, "original">, { w: number; h: number }> = {
  square: { w: 1080, h: 1080 },
  portrait: { w: 1080, h: 1350 },
  wide: { w: 1280, h: 720 },
};

const SHAPE_OPTIONS: Array<{ value: PhotoShape; labelKey: "shapeSquare" | "shapePortrait" | "shapeWide" | "shapeOriginal" }> = [
  { value: "square", labelKey: "shapeSquare" },
  { value: "portrait", labelKey: "shapePortrait" },
  { value: "wide", labelKey: "shapeWide" },
  { value: "original", labelKey: "shapeOriginal" },
];

/** Longest edge for "original" uploads. */
const ORIGINAL_MAX_EDGE = 1600;

type DraftImage = {
  id: string;
  sourceUrl: string;
  framedUrl: string;
  /** Settings the current framedUrl was rendered with. */
  framedKey?: string;
  fit: MediaFit;
  posX: number;
  posY: number;
};

function frameKey(item: DraftImage, shape: PhotoShape) {
  return `${shape}:${item.fit}:${item.posX.toFixed(1)}:${item.posY.toFixed(1)}`;
}

/** Way2News-style mosaic: 1 hero, 2 split, 3 left+stack, 4 grid, 5+ with +N */
export function MediaGallery({
  urls,
  className = "",
  onOpen,
}: {
  urls?: string[] | null;
  className?: string;
  /** When set, each photo becomes a button that opens the full-screen viewer. */
  onOpen?: (index: number) => void;
}) {
  const { locale } = useAuth();
  const list = (urls || []).filter(Boolean);
  if (!list.length) return null;

  const total = list.length;
  const shown = total <= 4 ? list : list.slice(0, 4);
  const extra = total > 4 ? total - 4 : 0;
  const layout = Math.min(shown.length, 4);

  return (
    <div
      className={`w2-media w2-media--${layout}${extra ? " has-more" : ""} ${className}`}
      aria-label={
        total === 1 ? `1 ${t(locale, "photo")}` : `${total} ${t(locale, "photos")}`
      }
    >
      {shown.map((url, i) => {
        const content = (
          <>
            {layout === 1 ? (
              <SafeImage
                src={url}
                alt=""
                fill
                className="w2-photo-backdrop"
                sizes="(max-width:768px) 100vw, 33vw"
              />
            ) : null}
            <SafeImage
              src={url}
              alt=""
              fill
              className="object-cover"
              sizes="(max-width:768px) 100vw, 33vw"
            />
            {extra > 0 && i === shown.length - 1 && (
              <span className="w2-media-more">+{extra}</span>
            )}
          </>
        );
        const cellClass = `w2-media-cell w2-media-cell--${i}`;
        return onOpen ? (
          <button
            key={`${url}-${i}`}
            type="button"
            className={`${cellClass} is-openable`}
            onClick={() => onOpen(i)}
            aria-label={tf(locale, "viewPhotoN", { n: i + 1 })}
          >
            {content}
          </button>
        ) : (
          <div key={`${url}-${i}`} className={cellClass}>
            {content}
          </div>
        );
      })}
    </div>
  );
}

/** Square avatar crop with pan + zoom (1–3). */
export async function frameAvatarToDataUrl(
  sourceUrl: string,
  posX: number,
  posY: number,
  zoom = 1,
  outSize = 512,
): Promise<string> {
  const img = await loadImage(sourceUrl);
  const canvas = document.createElement("canvas");
  canvas.width = outSize;
  canvas.height = outSize;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error(t(uiLocale(), "canvasUnavailable"));

  ctx.fillStyle = "#eef3f5";
  ctx.fillRect(0, 0, outSize, outSize);

  const z = Math.min(3, Math.max(1, zoom));
  const scale = Math.max(outSize / img.width, outSize / img.height) * z;
  const drawW = img.width * scale;
  const drawH = img.height * scale;
  const maxOx = Math.max(0, drawW - outSize);
  const maxOy = Math.max(0, drawH - outSize);
  const ox = -maxOx * (posX / 100);
  const oy = -maxOy * (posY / 100);

  ctx.drawImage(img, ox, oy, drawW, drawH);
  return canvas.toDataURL("image/jpeg", 0.92);
}

/** Render a photo into the chosen post shape (cover/contain + focal point). */
async function frameImageToDataUrl(
  sourceUrl: string,
  shape: PhotoShape,
  fit: MediaFit,
  posX: number,
  posY: number,
): Promise<string> {
  const img = await loadImage(sourceUrl);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error(t(uiLocale(), "canvasUnavailable"));

  if (shape === "original") {
    const scale = Math.min(1, ORIGINAL_MAX_EDGE / Math.max(img.width, img.height));
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.9);
  }

  const { w: outW, h: outH } = SHAPES[shape];
  canvas.width = outW;
  canvas.height = outH;

  const coverScale = Math.max(outW / img.width, outH / img.height);
  if (fit === "contain") {
    // Blurred fill so "Fit" never leaves flat bars around the photo
    const bw = img.width * coverScale;
    const bh = img.height * coverScale;
    ctx.fillStyle = "#0f1c22";
    ctx.fillRect(0, 0, outW, outH);
    ctx.filter = "blur(28px) brightness(0.7)";
    ctx.drawImage(img, (outW - bw) / 2 - 40, (outH - bh) / 2 - 40, bw + 80, bh + 80);
    ctx.filter = "none";
  }

  const scale =
    fit === "contain" ? Math.min(outW / img.width, outH / img.height) : coverScale;
  const drawW = img.width * scale;
  const drawH = img.height * scale;
  const ox =
    fit === "contain" ? (outW - drawW) / 2 : -Math.max(0, drawW - outW) * (posX / 100);
  const oy =
    fit === "contain" ? (outH - drawH) / 2 : -Math.max(0, drawH - outH) * (posY / 100);

  ctx.drawImage(img, ox, oy, drawW, drawH);
  return canvas.toDataURL("image/jpeg", 0.9);
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(t(uiLocale(), "couldNotLoadImage")));
    img.src = url;
  });
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function uiLocale(): Locale {
  if (typeof window === "undefined") return "en";
  const stored = localStorage.getItem("akasavani_locale");
  return isLocale(stored) ? stored : "en";
}

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

function newId() {
  return `img-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function ImageUploadField({
  label,
  maxImages = 6,
  onFramedUrlsChange,
  cardPreview,
  removeLabel,
  resetKey = 0,
  defaultShape = "square",
}: {
  label?: string;
  maxImages?: number;
  onFramedUrlsChange?: (framedDataUrls: string[]) => void;
  cardPreview?: (framedUrls: string[]) => ReactNode;
  removeLabel?: string;
  /** Bump after successful publish to clear drafts */
  resetKey?: number;
  defaultShape?: PhotoShape;
}) {
  const { locale } = useAuth();
  const fieldLabel = label ?? t(locale, "imagesOptional");
  const removeText = removeLabel ?? t(locale, "removeMember");
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    posX: number;
    posY: number;
  } | null>(null);
  const framedCb = useRef(onFramedUrlsChange);
  framedCb.current = onFramedUrlsChange;

  const [items, setItems] = useState<DraftImage[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [shape, setShape] = useState<PhotoShape>(defaultShape);

  const active = items.find((i) => i.id === activeId) || items[0] || null;

  useEffect(() => {
    setItems([]);
    setActiveId(null);
    setShape(defaultShape);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only on resetKey
  }, [resetKey]);

  useEffect(() => {
    framedCb.current?.(items.map((i) => i.framedUrl).filter(Boolean));
  }, [items]);

  const updateItem = useCallback((id: string, patch: Partial<DraftImage>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }, []);

  // Re-render any photo whose shape / fit / focal point changed (one at a time)
  useEffect(() => {
    const stale = items.find((it) => it.framedKey !== frameKey(it, shape));
    if (!stale) return;
    let cancelled = false;
    const key = frameKey(stale, shape);
    const timer = window.setTimeout(() => {
      void frameImageToDataUrl(stale.sourceUrl, shape, stale.fit, stale.posX, stale.posY)
        .catch(() => stale.sourceUrl)
        .then((framed) => {
          if (!cancelled) updateItem(stale.id, { framedUrl: framed, framedKey: key });
        });
    }, 80);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [items, shape, updateItem]);

  async function addFiles(fileList: FileList | null) {
    if (!fileList?.length) return;
    const room = maxImages - items.length;
    if (room <= 0) return;
    const files = Array.from(fileList).slice(0, room);
    const next: DraftImage[] = [];
    for (const file of files) {
      if (!file.type.startsWith("image/") && !/\.jfif$/i.test(file.name)) continue;
      const sourceUrl = await fileToDataUrl(file);
      next.push({
        id: newId(),
        sourceUrl,
        framedUrl: sourceUrl,
        fit: "cover",
        posX: 50,
        posY: 40,
      });
    }
    if (!next.length) return;
    setItems((prev) => [...prev, ...next].slice(0, maxImages));
    setActiveId(next[0].id);
    if (inputRef.current) inputRef.current.value = "";
  }

  function removeActive() {
    if (!active) return;
    setItems((prev) => {
      const filtered = prev.filter((i) => i.id !== active.id);
      setActiveId(filtered[0]?.id || null);
      return filtered;
    });
  }

  function clearAll() {
    if (inputRef.current) inputRef.current.value = "";
    setItems([]);
    setActiveId(null);
  }

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (!active || active.fit !== "cover" || shape === "original") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      posX: active.posX,
      posY: active.posY,
    };
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!dragRef.current || !active || active.fit !== "cover") return;
    const box = frameRef.current?.getBoundingClientRect();
    if (!box) return;
    const dx = ((e.clientX - dragRef.current.startX) / box.width) * 100;
    const dy = ((e.clientY - dragRef.current.startY) / box.height) * 100;
    updateItem(active.id, {
      posX: clamp(dragRef.current.posX - dx, 0, 100),
      posY: clamp(dragRef.current.posY - dy, 0, 100),
    });
  }

  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragRef.current = null;
  }

  const framedUrls = items.map((i) => i.framedUrl).filter(Boolean);
  const canAdd = items.length < maxImages;
  const activeIndex = active ? items.findIndex((i) => i.id === active.id) + 1 : 0;
  const cropping = shape !== "original";
  const draggable = Boolean(active && cropping && active.fit === "cover");
  const adjustStyle = cropping
    ? ({ "--shape-r": SHAPES[shape].w / SHAPES[shape].h } as CSSProperties)
    : undefined;

  return (
    <div className="mt-3">
      <span className="field-label">
        {fieldLabel}
        <span className="ml-1 font-normal text-[var(--text-soft)]">
          {items.length}/{maxImages}
        </span>
      </span>

      <div className="media-shape-picker">
        <span className="media-shape-label">{t(locale, "photoShape")}</span>
        <div className="media-shape-options" role="radiogroup" aria-label={t(locale, "photoShape")}>
          {SHAPE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={shape === opt.value}
              className={`media-shape-btn ${shape === opt.value ? "is-active" : ""}`}
              onClick={() => setShape(opt.value)}
            >
              <span className={`media-shape-icon is-${opt.value}`} aria-hidden />
              {t(locale, opt.labelKey)}
            </button>
          ))}
        </div>
        <span className="media-shape-hint">{t(locale, "photoShapeHint")}</span>
      </div>

      {!items.length ? (
        <label htmlFor={inputId} className="media-upload-drop mt-1.5">
          <strong>{t(locale, "addPhotos")}</strong>
          <span>{tf(locale, "upToImages", { n: maxImages })}</span>
        </label>
      ) : (
        <div className="media-composer mt-1.5">
          <div className="media-composer-toolbar">
            <div className="media-thumb-row">
              {items.map((it, idx) => (
                <button
                  key={it.id}
                  type="button"
                  className={`media-thumb ${it.id === active?.id ? "is-active" : ""}`}
                  onClick={() => setActiveId(it.id)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={it.framedUrl || it.sourceUrl} alt={tf(locale, "photoN", { n: idx + 1 })} />
                </button>
              ))}
              {canAdd && (
                <label htmlFor={inputId} className="media-thumb media-thumb-add" title={t(locale, "addPhoto")}>
                  +
                </label>
              )}
            </div>
            <div className="media-composer-actions">
              <Button type="button" size="sm" variant="ghost" onClick={removeActive}>
                {removeText}
              </Button>
              {items.length > 1 && (
                <Button type="button" size="sm" variant="ghost" onClick={clearAll}>
                  {t(locale, "clear")}
                </Button>
              )}
            </div>
          </div>

          {cardPreview && framedUrls.length > 0 && (
            <div className="media-post-pane">
              <div className="media-pane-head">
                <span>{t(locale, "postPreview")}</span>
              </div>
              <div className="media-card-preview">{cardPreview(framedUrls)}</div>
            </div>
          )}

          {active && (
            <div className="media-adjust-pane media-adjust-pane--bar">
              <div className="media-pane-head">
                <span>{tf(locale, "editPhotoN", { n: activeIndex })}</span>
                {cropping && (
                  <div className="media-fit-bar" role="group" aria-label={t(locale, "fitMode")}>
                    <button
                      type="button"
                      className={active.fit === "cover" ? "is-active" : ""}
                      onClick={() => updateItem(active.id, { fit: "cover" })}
                    >
                      {t(locale, "fill")}
                    </button>
                    <button
                      type="button"
                      className={active.fit === "contain" ? "is-active" : ""}
                      onClick={() => updateItem(active.id, { fit: "contain" })}
                    >
                      {t(locale, "fit")}
                    </button>
                  </div>
                )}
              </div>
              <div
                ref={frameRef}
                className={`media-cover media-cover--adjust ${cropping ? "is-shaped" : "is-original"} ${draggable ? "is-draggable" : ""}`}
                style={adjustStyle}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={active.sourceUrl}
                  alt={t(locale, "adjustCrop")}
                  draggable={false}
                  style={{
                    objectFit: cropping ? active.fit : "contain",
                    objectPosition: `${active.posX}% ${active.posY}%`,
                  }}
                />
                {draggable && (
                  <span className="media-drag-hint">{t(locale, "dragToReframe")}</span>
                )}
              </div>
              {draggable && (
                <div className="media-fit-bar media-fit-bar--pos">
                  <button type="button" onClick={() => updateItem(active.id, { posY: 0 })}>
                    {t(locale, "top")}
                  </button>
                  <button
                    type="button"
                    onClick={() => updateItem(active.id, { posX: 50, posY: 50 })}
                  >
                    {t(locale, "center")}
                  </button>
                  <button type="button" onClick={() => updateItem(active.id, { posY: 100 })}>
                    {t(locale, "bottom")}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <input
        ref={inputRef}
        id={inputId}
        type="file"
        multiple
        accept="image/png,image/jpeg,image/webp,.jpg,.jpeg,.png,.webp,.jfif"
        className="sr-only"
        onChange={(e) => void addFiles(e.target.files)}
      />
    </div>
  );
}
