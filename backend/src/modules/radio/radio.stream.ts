import dns from "node:dns/promises";
import net from "node:net";

/** Radio Garden channel ids (nanoid-style, may start with _ or -). */
export const RADIO_CHANNEL_ID_RE = /^[A-Za-z0-9_-]{4,40}$/;

const MAX_REDIRECTS = 6;
const CONNECT_TIMEOUT_MS = 12_000;
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export class RadioStreamError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function ipv4Octets(ip: string): number[] | null {
  const parts = ip.split(".").map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return null;
  }
  return parts;
}

export function isPrivateAddress(ip: string): boolean {
  const mapped = ip.toLowerCase().startsWith("::ffff:") ? ip.slice(7) : ip;
  const v4 = ipv4Octets(mapped);
  if (v4) {
    const [a, b] = v4;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }

  const lower = ip.toLowerCase();
  if (lower === "::1" || lower === "::") return true;
  if (lower.startsWith("fc") || lower.startsWith("fd")) return true;
  if (/^fe[89ab][0-9a-f]:/.test(lower)) return true;
  return false;
}

function hostnameOf(url: URL): string {
  return url.hostname.replace(/^\[|\]$/g, "");
}

export async function assertPublicHttpUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new RadioStreamError(502, "Invalid stream redirect");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new RadioStreamError(502, "Unsupported stream protocol");
  }

  const host = hostnameOf(url).toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) {
    throw new RadioStreamError(502, "Stream host is not allowed");
  }

  if (net.isIP(host)) {
    if (isPrivateAddress(host)) {
      throw new RadioStreamError(502, "Stream host is not allowed");
    }
    return url;
  }

  let records: Array<{ address: string }>;
  try {
    records = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new RadioStreamError(502, "Could not resolve stream host");
  }
  if (!records.length || records.some((row) => isPrivateAddress(row.address))) {
    throw new RadioStreamError(502, "Stream host is not allowed");
  }
  return url;
}

function looksLikeAudio(contentType: string, headers: Headers): boolean {
  const type = contentType.split(";")[0].trim().toLowerCase();
  if (!type) {
    return Boolean(headers.get("icy-name") || headers.get("icy-br") || headers.get("icy-metaint"));
  }
  if (type.startsWith("audio/")) return true;
  if (type === "application/ogg" || type === "application/octet-stream") return true;
  return false;
}

function isTlsFailure(err: unknown): boolean {
  const code = String(
    (err as { cause?: { code?: string }; code?: string })?.cause?.code ||
      (err as { code?: string })?.code ||
      "",
  );
  return /CERT|SSL|TLS|UNABLE_TO_VERIFY|SELF_SIGNED|ALTNAME|LEAF_SIGNATURE/i.test(code);
}

async function fetchStreamHop(
  url: string,
  signal: AbortSignal,
): Promise<Response> {
  const init: RequestInit = {
    method: "GET",
    redirect: "manual",
    signal,
    headers: {
      Accept: "audio/mpeg,audio/*;q=0.9,*/*;q=0.8",
      "User-Agent": BROWSER_UA,
      Referer: "https://radio.garden/",
      "Icy-MetaData": "0",
    },
  };

  try {
    return await fetch(url, init);
  } catch (err) {
    // Some station CDNs present incomplete TLS chains. Browsers still play them;
    // Node rejects the handshake. Retry the same public host over HTTP.
    if (url.startsWith("https://") && isTlsFailure(err) && !signal.aborted) {
      const httpUrl = `http://${url.slice("https://".length)}`;
      await assertPublicHttpUrl(httpUrl);
      return await fetch(httpUrl, init);
    }
    throw err;
  }
}

/**
 * Follow Radio Garden listen redirects server-side and return the live audio response.
 * Caller must consume/cancel `response.body` and abort `controller` when the client leaves.
 */
export async function openRadioGardenStream(channelId: string): Promise<{
  response: Response;
  controller: AbortController;
}> {
  if (!RADIO_CHANNEL_ID_RE.test(channelId)) {
    throw new RadioStreamError(400, "Invalid station");
  }

  const controller = new AbortController();
  let current = `https://radio.garden/api/ara/content/listen/${encodeURIComponent(channelId)}/channel.mp3`;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    await assertPublicHttpUrl(current);

    const timer = setTimeout(() => controller.abort(), CONNECT_TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetchStreamHop(current, controller.signal);
    } catch (err) {
      clearTimeout(timer);
      if (controller.signal.aborted) {
        throw new RadioStreamError(504, "Radio stream timed out");
      }
      throw err;
    }
    clearTimeout(timer);

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      void response.body?.cancel();
      if (!location) {
        throw new RadioStreamError(502, "Radio stream redirect missing");
      }
      current = new URL(location, current).toString();
      continue;
    }

    if (!response.ok) {
      void response.body?.cancel();
      throw new RadioStreamError(502, "Radio stream unavailable");
    }

    const contentType = response.headers.get("content-type") || "";
    if (!looksLikeAudio(contentType, response.headers)) {
      void response.body?.cancel();
      throw new RadioStreamError(502, "Radio stream unavailable");
    }

    return { response, controller };
  }

  throw new RadioStreamError(502, "Too many stream redirects");
}
