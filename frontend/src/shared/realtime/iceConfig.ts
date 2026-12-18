/** Shared WebRTC ICE config — STUN always; optional TURN via API or public env */

let cached: RTCConfiguration | null = null;
let fetchPromise: Promise<RTCConfiguration> | null = null;

function parseTurnUrls() {
  const raw = process.env.NEXT_PUBLIC_TURN_URLS || "";
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function localIceConfiguration(): RTCConfiguration {
  const iceServers: RTCIceServer[] = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ];

  const turnUrls = parseTurnUrls();
  const username = process.env.NEXT_PUBLIC_TURN_USERNAME || "";
  const credential = process.env.NEXT_PUBLIC_TURN_CREDENTIAL || "";
  if (turnUrls.length && username && credential) {
    iceServers.push({
      urls: turnUrls,
      username,
      credential,
    });
  }

  return { iceServers, iceCandidatePoolSize: 4 };
}

/** Sync fallback (used immediately; refreshIceConfiguration warms from API) */
export function getIceConfiguration(): RTCConfiguration {
  return cached || localIceConfiguration();
}

/** Prefetch ICE from backend (TURN from server env). Auth required for TURN. */
export function refreshIceConfiguration(token?: string | null): Promise<RTCConfiguration> {
  if (cached) return Promise.resolve(cached);
  if (fetchPromise) return fetchPromise;

  const base = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api").replace(
    /\/$/,
    "",
  );

  const headers: HeadersInit = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  fetchPromise = fetch(`${base}/webrtc/ice`, { headers })
    .then(async (res) => {
      if (!res.ok) throw new Error("ice fetch failed");
      const data = (await res.json()) as RTCConfiguration;
      if (data?.iceServers?.length) {
        cached = {
          iceServers: data.iceServers,
          iceCandidatePoolSize: data.iceCandidatePoolSize ?? 4,
        };
        return cached;
      }
      throw new Error("empty ice");
    })
    .catch(() => {
      cached = localIceConfiguration();
      return cached;
    })
    .finally(() => {
      fetchPromise = null;
    });

  return fetchPromise;
}
