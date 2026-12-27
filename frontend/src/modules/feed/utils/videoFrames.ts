const POSTER_MAX_EDGE = 1080;
const POSTER_QUALITY = 0.82;

function once(video: HTMLVideoElement, event: string, timeoutMs = 8000) {
  return new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error(`Video ${event} timed out`));
    }, timeoutMs);
    const onEvent = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("Video could not be read"));
    };
    function cleanup() {
      window.clearTimeout(timer);
      video.removeEventListener(event, onEvent);
      video.removeEventListener("error", onError);
    }
    video.addEventListener(event, onEvent);
    video.addEventListener("error", onError);
  });
}

/** Off-screen video used to grab cover frames from a picked or recorded clip. */
export async function openFrameSource(src: string) {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.crossOrigin = "anonymous";
  const ready = once(video, "loadeddata");
  video.src = src;
  await ready;

  // MediaRecorder WebM reports Infinity until the end has been seeked once
  if (!Number.isFinite(video.duration)) {
    const known = once(video, "durationchange").catch(() => undefined);
    video.currentTime = 1e7;
    await known;
    await seek(video, 0).catch(() => undefined);
  }
  return video;
}

export function frameDuration(video: HTMLVideoElement) {
  return Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
}

export async function seek(video: HTMLVideoElement, time: number) {
  const max = frameDuration(video);
  const target = Math.max(0, max ? Math.min(time, Math.max(0, max - 0.05)) : time);
  if (Math.abs(video.currentTime - target) < 0.01 && video.readyState >= 2) return;
  const done = once(video, "seeked");
  video.currentTime = target;
  await done;
}

export function drawFrame(video: HTMLVideoElement): string {
  const w = video.videoWidth;
  const h = video.videoHeight;
  if (!w || !h) throw new Error("Video has no frames");
  const scale = Math.min(1, POSTER_MAX_EDGE / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", POSTER_QUALITY);
}

export function closeFrameSource(video: HTMLVideoElement) {
  video.removeAttribute("src");
  video.load();
}

/** Evenly spaced candidate times, skipping the very first (often black) frame. */
export function candidateTimes(duration: number, count: number) {
  if (!duration) return [0];
  if (duration < 1.5) return [Math.min(0.1, duration / 2)];
  return Array.from({ length: count }, (_, i) => (duration * (i + 0.5)) / count);
}

/** One cover frame (around 1s in) for clips where nobody picks a frame by hand. */
export async function captureCoverFrame(src: string, at = 1): Promise<string | null> {
  let video: HTMLVideoElement | null = null;
  try {
    video = await openFrameSource(src);
    const duration = frameDuration(video);
    await seek(video, duration ? Math.min(at, duration / 2) : at);
    return drawFrame(video);
  } catch {
    return null;
  } finally {
    if (video) closeFrameSource(video);
  }
}
