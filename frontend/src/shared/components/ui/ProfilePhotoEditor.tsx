"use client";

import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Button } from "./Button";
import { frameAvatarToDataUrl } from "./ImageUploadField";

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function ProfilePhotoEditor({
  file,
  open,
  busy,
  onCancel,
  onApply,
}: {
  file: File | null;
  open: boolean;
  busy?: boolean;
  onCancel: () => void;
  onApply: (framedDataUrl: string) => void | Promise<void>;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    posX: number;
    posY: number;
  } | null>(null);

  const [sourceUrl, setSourceUrl] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [posX, setPosX] = useState(50);
  const [posY, setPosY] = useState(40);
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState("");
  const [framing, setFraming] = useState(false);

  useEffect(() => {
    if (!open || !file) {
      setSourceUrl("");
      setPreviewUrl("");
      return;
    }
    let cancelled = false;
    setPosX(50);
    setPosY(40);
    setZoom(1);
    setError("");
    void fileToDataUrl(file).then((url) => {
      if (!cancelled) setSourceUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [open, file]);

  useEffect(() => {
    if (!sourceUrl) return;
    let cancelled = false;
    const t = window.setTimeout(() => {
      setFraming(true);
      void frameAvatarToDataUrl(sourceUrl, posX, posY, zoom)
        .then((framed) => {
          if (!cancelled) setPreviewUrl(framed);
        })
        .catch(() => {
          if (!cancelled) setPreviewUrl(sourceUrl);
        })
        .finally(() => {
          if (!cancelled) setFraming(false);
        });
    }, 60);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [sourceUrl, posX, posY, zoom]);

  if (!open || !file) return null;

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      posX,
      posY,
    };
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!dragRef.current) return;
    const box = frameRef.current?.getBoundingClientRect();
    if (!box) return;
    const dx = ((e.clientX - dragRef.current.startX) / box.width) * 100;
    const dy = ((e.clientY - dragRef.current.startY) / box.height) * 100;
    setPosX(clamp(dragRef.current.posX - dx, 0, 100));
    setPosY(clamp(dragRef.current.posY - dy, 0, 100));
  }

  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragRef.current = null;
  }

  async function apply() {
    setError("");
    try {
      const framed =
        previewUrl || (await frameAvatarToDataUrl(sourceUrl, posX, posY, zoom));
      await onApply(framed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not apply photo");
    }
  }

  const liveScale = Math.max(1, zoom) * 100;

  return (
    <div className="photo-editor-overlay" role="dialog" aria-modal="true" aria-label="Adjust photo">
      <div className="photo-editor-card">
        <div className="photo-editor-head">
          <div>
            <h2>Adjust photo</h2>
            <p>Drag to reframe · use zoom to resize</p>
          </div>
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
        </div>

        <div className="photo-editor-stage">
          <div
            ref={frameRef}
            className="photo-editor-circle is-draggable"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          >
            {sourceUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={sourceUrl}
                alt="Adjust crop"
                draggable={false}
                style={{
                  objectFit: "cover",
                  objectPosition: `${posX}% ${posY}%`,
                  transform: `scale(${zoom})`,
                  transformOrigin: `${posX}% ${posY}%`,
                }}
              />
            ) : (
              <span className="meta">Loading…</span>
            )}
            <span className="photo-editor-hint">Drag to move</span>
          </div>

          <div className="photo-editor-preview">
            <p>Preview</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={previewUrl || sourceUrl} alt="" />
            {framing && <span className="meta">Updating…</span>}
          </div>
        </div>

        <label className="photo-editor-zoom">
          <span>Zoom · {Math.round(liveScale)}%</span>
          <input
            type="range"
            min={1}
            max={3}
            step={0.05}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
          />
        </label>

        <div className="photo-editor-presets" role="group" aria-label="Position presets">
          <Button type="button" size="sm" variant="ghost" onClick={() => { setPosX(50); setPosY(0); }}>
            Top
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setPosX(50);
              setPosY(50);
              setZoom(1);
            }}
          >
            Center
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => { setPosX(50); setPosY(100); }}>
            Bottom
          </Button>
        </div>

        {error && <p className="photo-editor-error">{error}</p>}

        <div className="photo-editor-actions">
          <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
          <Button type="button" disabled={busy || !sourceUrl} onClick={() => void apply()}>
            {busy ? "Uploading…" : "Use photo"}
          </Button>
        </div>
      </div>
    </div>
  );
}
