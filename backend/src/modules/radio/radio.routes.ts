import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { Router } from "express";
import { requireAuth, type AuthRequest } from "../../shared/middleware/auth.middleware.js";
import { radioListenRateLimit, radioSearchRateLimit } from "../../shared/middleware/rateLimit.js";
import {
  openRadioGardenStream,
  RADIO_CHANNEL_ID_RE,
  RadioStreamError,
} from "./radio.stream.js";

const router = Router();

type GardenHit = {
  id: string;
  title: string;
  subtitle: string;
  type: string;
  url: string;
  placeId?: string;
  country?: string;
};

function channelIdFromUrl(url: string) {
  const parts = url.split("/").filter(Boolean);
  return parts[parts.length - 1] || "";
}

/**
 * Proxy a Radio Garden live stream.
 * The browser cannot play the Garden listen URL: it 302s to third-party hosts
 * that our CSP media-src does not allow, and HTTPS pages cannot follow HTTP streams.
 * HTML audio cannot send a Bearer token, so this is IP rate-limited instead.
 */
router.get("/listen/:channelId", radioListenRateLimit, async (req, res) => {
  const channelId = String(req.params.channelId || "");
  if (!RADIO_CHANNEL_ID_RE.test(channelId)) {
    res.status(400).json({ error: "Invalid station" });
    return;
  }

  req.setTimeout(0);
  res.setTimeout(0);

  let opened: Awaited<ReturnType<typeof openRadioGardenStream>> | null = null;
  const onClose = () => {
    // GET `req` closes as soon as the request is received; abort only if the
    // client dropped the response before the stream finished.
    if (!res.writableEnded) opened?.controller.abort();
  };
  res.on("close", onClose);

  try {
    opened = await openRadioGardenStream(channelId);
    const { response } = opened;
    if (!response.body) {
      res.status(502).json({ error: "Radio stream unavailable" });
      return;
    }

    const contentType = response.headers.get("content-type") || "audio/mpeg";
    res.status(200);
    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();

    await pipeline(Readable.fromWeb(response.body as import("node:stream/web").ReadableStream), res);
  } catch (err) {
    if (res.writableEnded || res.destroyed) return;
    const status = err instanceof RadioStreamError ? err.status : 502;
    const message = err instanceof RadioStreamError ? err.message : "Could not start radio stream";
    if (!(err instanceof RadioStreamError)) {
      console.error("[radio/listen]", channelId, err);
    }
    if (!res.headersSent) {
      res.status(status).json({ error: message });
      return;
    }
    res.destroy();
  } finally {
    res.off("close", onClose);
  }
});

/**
 * Proxy Radio Garden search (authenticated + rate-limited).
 * Public access would let anyone burn our upstream quota.
 */
router.get(
  "/search",
  requireAuth,
  radioSearchRateLimit,
  async (req: AuthRequest, res) => {
    const q = String(req.query.q || "").trim();
    if (q.length < 2) {
      res.json({ hits: [] as GardenHit[] });
      return;
    }
    if (q.length > 80) {
      res.status(400).json({ error: "Query too long" });
      return;
    }

    try {
      const upstream = await fetch(
        `https://radio.garden/api/search?q=${encodeURIComponent(q)}`,
        {
          headers: {
            Accept: "application/json",
            "User-Agent": "AkasavaniRadio/1.0",
          },
          signal: AbortSignal.timeout(8_000),
        },
      );

      if (!upstream.ok) {
        res.status(502).json({ error: "Radio Garden search unavailable" });
        return;
      }

      const data = (await upstream.json()) as {
        hits?: { hits?: Array<{ _source?: { page?: Record<string, unknown> } }> };
      };

      const hits: GardenHit[] = [];
      for (const row of data.hits?.hits || []) {
        const page = row._source?.page || {};
        const url = String(page.url || "");
        const type = String(page.type || "");
        const id = channelIdFromUrl(url);
        if (!id || !url) continue;

        const place =
          page.place && typeof page.place === "object"
            ? (page.place as { id?: string; title?: string })
            : undefined;
        const country =
          page.country && typeof page.country === "object"
            ? (page.country as { title?: string })
            : undefined;

        hits.push({
          id,
          title: String(page.title || "Station"),
          subtitle: String(
            page.subtitle ||
              [place?.title, country?.title].filter(Boolean).join(", ") ||
              "",
          ),
          type,
          url,
          placeId: place?.id,
          country: country?.title,
        });

        if (hits.length >= 24) break;
      }

      res.json({ hits });
    } catch (err) {
      console.error("[radio/search]", err);
      res.status(502).json({ error: "Could not reach Radio Garden" });
    }
  },
);

export default router;
