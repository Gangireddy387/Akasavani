import fs from "fs";

export type SniffedUpload = {
  mime: string;
  kind: "image" | "video" | "audio" | "file";
  ext: string;
};

const IMAGE_ALIASES: Record<string, string> = {
  "image/jpg": "image/jpeg",
  "image/jpeg": "image/jpeg",
  "image/png": "image/png",
  "image/webp": "image/webp",
  "image/gif": "image/gif",
};

function startsWith(buf: Buffer, bytes: number[], offset = 0) {
  if (buf.length < offset + bytes.length) return false;
  return bytes.every((b, i) => buf[offset + i] === b);
}

function ascii(buf: Buffer, start: number, len: number) {
  return buf.subarray(start, start + len).toString("ascii");
}

function looksLikeText(buf: Buffer) {
  if (!buf.length) return false;
  const sample = buf.subarray(0, Math.min(buf.length, 8192));
  if (sample.includes(0)) return false;
  let weird = 0;
  for (const b of sample) {
    if (b === 9 || b === 10 || b === 13) continue;
    if (b < 32) weird += 1;
  }
  return weird / sample.length < 0.05;
}

function isFtyp(buf: Buffer) {
  return buf.length >= 12 && ascii(buf, 4, 4) === "ftyp";
}

/** Identify a file from its leading bytes. Returns null when the type is unknown. */
export function sniffUpload(buf: Buffer): SniffedUpload | null {
  if (!buf.length) return null;

  if (startsWith(buf, [0xff, 0xd8, 0xff])) {
    return { mime: "image/jpeg", kind: "image", ext: ".jpg" };
  }
  if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { mime: "image/png", kind: "image", ext: ".png" };
  }
  if (ascii(buf, 0, 6) === "GIF87a" || ascii(buf, 0, 6) === "GIF89a") {
    return { mime: "image/gif", kind: "image", ext: ".gif" };
  }
  if (ascii(buf, 0, 4) === "RIFF" && ascii(buf, 8, 4) === "WEBP") {
    return { mime: "image/webp", kind: "image", ext: ".webp" };
  }
  if (ascii(buf, 0, 4) === "RIFF" && ascii(buf, 8, 4) === "WAVE") {
    return { mime: "audio/wav", kind: "audio", ext: ".wav" };
  }
  if (startsWith(buf, [0x1a, 0x45, 0xdf, 0xa3])) {
    return { mime: "video/webm", kind: "video", ext: ".webm" };
  }
  if (isFtyp(buf)) {
    const brand = ascii(buf, 8, 4).toLowerCase();
    if (brand.startsWith("qt")) {
      return { mime: "video/quicktime", kind: "video", ext: ".mov" };
    }
    return { mime: "video/mp4", kind: "video", ext: ".mp4" };
  }
  if (ascii(buf, 0, 4) === "OggS") {
    return { mime: "audio/ogg", kind: "audio", ext: ".ogg" };
  }
  if (ascii(buf, 0, 3) === "ID3" || startsWith(buf, [0xff, 0xfb]) || startsWith(buf, [0xff, 0xf3])) {
    return { mime: "audio/mpeg", kind: "audio", ext: ".mp3" };
  }
  if (ascii(buf, 0, 4) === "%PDF") {
    return { mime: "application/pdf", kind: "file", ext: ".pdf" };
  }
  if (startsWith(buf, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
    return { mime: "application/msword", kind: "file", ext: ".doc" };
  }
  if (startsWith(buf, [0x50, 0x4b, 0x03, 0x04]) || startsWith(buf, [0x50, 0x4b, 0x05, 0x06])) {
    return { mime: "application/zip", kind: "file", ext: ".zip" };
  }
  if (looksLikeText(buf)) {
    return { mime: "text/plain", kind: "file", ext: ".txt" };
  }
  return null;
}

export function readUploadHead(filePath: string, bytes = 64): Buffer {
  const fd = fs.openSync(filePath, "r");
  try {
    const buf = Buffer.alloc(bytes);
    const n = fs.readSync(fd, buf, 0, bytes, 0);
    return buf.subarray(0, n);
  } finally {
    fs.closeSync(fd);
  }
}

export function canonicalMime(mime: string) {
  const raw = String(mime || "").split(";")[0].trim().toLowerCase();
  if (raw === "video/x-matroska" || raw === "video/matroska") return "video/webm";
  return IMAGE_ALIASES[raw] || raw;
}

const ZIP_MIMES = new Set([
  "application/zip",
  "application/x-zip-compressed",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/msword",
  "application/vnd.ms-excel",
]);

/** True when the claimed Content-Type is compatible with the sniffed bytes. */
export function claimedMimeMatches(claimed: string, sniffed: SniffedUpload) {
  const want = canonicalMime(claimed);
  if (want === sniffed.mime) return true;
  if (want === "image/jpeg" && sniffed.mime === "image/jpeg") return true;
  if (ZIP_MIMES.has(want) && sniffed.mime === "application/zip") return true;
  if (
    (want === "application/msword" || want === "application/vnd.ms-excel") &&
    sniffed.mime === "application/msword"
  ) {
    return true;
  }
  if ((want === "text/plain" || want === "text/csv") && sniffed.mime === "text/plain") {
    return true;
  }
  if (want === "audio/webm" && sniffed.mime === "video/webm") return true;
  if (want === "video/ogg" && sniffed.mime === "audio/ogg") return true;
  if (want === "audio/mp4" && sniffed.mime === "video/mp4") return true;
  return false;
}

export function mediaSniffAllowed(sniffed: SniffedUpload | null) {
  return Boolean(sniffed && (sniffed.kind === "image" || sniffed.kind === "video"));
}

export function chatSniffAllowed(sniffed: SniffedUpload | null) {
  return Boolean(sniffed);
}
