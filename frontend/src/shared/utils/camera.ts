export function cameraAccessError(): "insecure" | "unsupported" | null {
  if (typeof window === "undefined") return "unsupported";
  if (!window.isSecureContext) return "insecure";
  if (!navigator.mediaDevices?.getUserMedia) return "unsupported";
  return null;
}

export async function getCameraStream(options?: {
  facingMode?: "user" | "environment";
  audio?: boolean;
}): Promise<MediaStream> {
  const blocked = cameraAccessError();
  if (blocked) {
    throw new Error(blocked);
  }
  const audio = options?.audio !== false;
  const facingMode = options?.facingMode || "user";
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: facingMode } },
      audio,
    });
  } catch {
    return await navigator.mediaDevices.getUserMedia({ video: true, audio });
  }
}
