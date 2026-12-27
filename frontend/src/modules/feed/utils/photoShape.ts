import { useEffect, useState } from "react";

export type FeedPhotoShape = "square" | "portrait" | "wide";

const shapeCache = new Map<string, FeedPhotoShape>();

export function shapeFromRatio(ratio: number): FeedPhotoShape {
  if (!Number.isFinite(ratio) || ratio <= 0) return "wide";
  if (ratio < 0.9) return "portrait";
  if (ratio <= 1.12) return "square";
  return "wide";
}

/** Natural shape of a feed photo, so the card cover can match it (1:1, 4:5, wide). */
export function usePhotoShape(url?: string | null): FeedPhotoShape | null {
  const [shape, setShape] = useState<FeedPhotoShape | null>(() =>
    url ? shapeCache.get(url) ?? null : null,
  );

  useEffect(() => {
    if (!url) {
      setShape(null);
      return;
    }
    const cached = shapeCache.get(url);
    if (cached) {
      setShape(cached);
      return;
    }
    let cancelled = false;
    const img = new window.Image();
    img.onload = () => {
      const next = shapeFromRatio(img.naturalWidth / img.naturalHeight);
      shapeCache.set(url, next);
      if (!cancelled) setShape(next);
    };
    img.src = url;
    return () => {
      cancelled = true;
    };
  }, [url]);

  return shape;
}
