/** Shared WebRTC ICE config — STUN always; TURN comes from the authenticated API. */

type IcePayload = RTCConfiguration & { turnConfigured?: boolean };

let iceAuthToken: string | null = null;
let cached: IcePayload | null = null;
let cachedAt = 0;
let fetchPromise: Promise<IcePayload> | null = null;

const CACHE_MS = 4 * 60 * 1000;

function localIceConfiguration(): IcePayload {
  return {
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
    ],
    iceCandidatePoolSize: 4,
    turnConfigured: false,
  };
}

export function bindIceAuth(token: string | null) {
  if (iceAuthToken !== token) {
    cached = null;
    cachedAt = 0;
  }
  iceAuthToken = token;
}

/** Sync fallback used only if a peer connection is created before the API returns. */
export function getIceConfiguration(): RTCConfiguration {
  return cached || localIceConfiguration();
}

export function isTurnConfigured() {
  return Boolean(cached?.turnConfigured);
}

/** Fetch STUN+TURN from the backend. Live and calls should await this first. */
export function ensureIceConfiguration(token?: string | null): Promise<RTCConfiguration> {
  const auth = token ?? iceAuthToken;
  if (token) bindIceAuth(token);
  if (cached && Date.now() - cachedAt < CACHE_MS) return Promise.resolve(cached);
  if (fetchPromise) return fetchPromise;

  const base = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api").replace(
    /\/$/,
    "",
  );

  const headers: HeadersInit = {};
  if (auth) headers.Authorization = `Bearer ${auth}`;

  fetchPromise = fetch(`${base}/webrtc/ice`, { headers })
    .then(async (res) => {
      if (!res.ok) throw new Error("ice fetch failed");
      const data = (await res.json()) as IcePayload;
      if (data?.iceServers?.length) {
        cached = {
          iceServers: data.iceServers,
          iceCandidatePoolSize: data.iceCandidatePoolSize ?? 4,
          turnConfigured: Boolean(data.turnConfigured),
        };
        cachedAt = Date.now();
        return cached;
      }
      throw new Error("empty ice");
    })
    .catch(() => {
      cached = localIceConfiguration();
      cachedAt = Date.now();
      return cached;
    })
    .finally(() => {
      fetchPromise = null;
    });

  return fetchPromise;
}

/** @deprecated Use ensureIceConfiguration */
export function refreshIceConfiguration(token?: string | null): Promise<RTCConfiguration> {
  return ensureIceConfiguration(token);
}
