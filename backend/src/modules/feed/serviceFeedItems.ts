import { invalidateFeedCache } from "../../shared/cache/feedCache.js";
import { query } from "../../shared/database/postgres.js";
import { mapCivic, mapEvent, mapJob } from "../../shared/database/mappers.js";
import {
  emitPostCreated,
  emitPostDeleted,
  emitPostUpdated,
} from "../../shared/realtime/socket.js";
import { toIsoTimestamp } from "../../shared/time/isoTimestamp.js";

export type ServiceModule = "job" | "event" | "civic" | "alert" | "classified";

type Row = Record<string, unknown>;

export function mixInHref(module: ServiceModule, id: string) {
  const path: Record<ServiceModule, string> = {
    job: "/app/jobs",
    event: "/app/events",
    civic: "/app/civic",
    alert: "/app/alerts",
    classified: "/app/classifieds",
  };
  return `${path[module]}?id=${encodeURIComponent(id)}`;
}

function rowLocation(row: Row) {
  return {
    state: String(row.state),
    district: String(row.district),
    mandal: String(row.mandal || ""),
    village: String(row.village || ""),
  };
}

function rowMediaUrls(row: Row): string[] {
  const raw = row.media_urls;
  try {
    if (Array.isArray(raw)) return raw.map(String).filter(Boolean);
    if (typeof raw === "string" && raw.trim()) {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
    }
  } catch {
    /* fall through */
  }
  return [];
}

const ENGAGEMENT_DEFAULTS = {
  language: "en",
  likes: [],
  comments: [],
  reportCount: 0,
  likeCount: 0,
  commentCount: 0,
  likedByMe: false,
};

export function jobFeedItem(row: Row) {
  const job = mapJob(row);
  return {
    ...ENGAGEMENT_DEFAULTS,
    id: `job:${job.id}`,
    authorId: job.postedBy,
    type: "job",
    title: job.title,
    body: [job.company, job.salary ? `Salary: ${job.salary}` : "", job.description]
      .filter(Boolean)
      .join("\n"),
    mediaUrl: job.mediaUrl,
    mediaUrls: job.mediaUrls,
    location: job.location,
    verifiedLocal: true,
    createdAt: job.createdAt,
    author: { name: job.company },
    sourceModule: "job",
    href: mixInHref("job", job.id),
    salary: job.salary,
  };
}

export function eventFeedItem(row: Row) {
  const event = mapEvent(row);
  return {
    ...ENGAGEMENT_DEFAULTS,
    id: `event:${event.id}`,
    authorId: event.organizerId,
    type: "event",
    title: event.title,
    body: [`Venue: ${event.venue}`, event.description].join("\n"),
    mediaUrl: event.mediaUrl,
    mediaUrls: event.mediaUrls,
    location: event.location,
    verifiedLocal: true,
    createdAt: event.createdAt,
    author: { name: "Local event" },
    sourceModule: "event",
    href: mixInHref("event", event.id),
    venue: event.venue,
    startsAt: event.startsAt,
  };
}

/** Expects `author_name` / `author_verified` joined from users. */
export function alertFeedItem(row: Row) {
  return {
    ...ENGAGEMENT_DEFAULTS,
    id: `alert:${row.id}`,
    authorId: row.author_id ? String(row.author_id) : "",
    type: "alert",
    title: `⚠ ${String(row.title)}`,
    body: String(row.body),
    location: rowLocation(row),
    verifiedLocal: Boolean(row.author_verified),
    createdAt: toIsoTimestamp(row.created_at),
    author: {
      name: row.author_name ? String(row.author_name) : "Local alert",
      verified: Boolean(row.author_verified),
    },
    sourceModule: "alert",
    href: mixInHref("alert", String(row.id)),
    severity: String(row.severity || "info"),
    alertKind: String(row.kind || "general"),
  };
}

/** Expects `poster_name` / `poster_verified` joined from users. */
export function classifiedFeedItem(row: Row) {
  const mediaUrls = rowMediaUrls(row);
  return {
    ...ENGAGEMENT_DEFAULTS,
    id: `classified:${row.id}`,
    authorId: row.posted_by ? String(row.posted_by) : "",
    type: "classified",
    title: String(row.title),
    body: [row.price ? `₹ ${row.price}` : "", String(row.description)]
      .filter(Boolean)
      .join("\n"),
    mediaUrl: row.media_url ? String(row.media_url) : mediaUrls[0],
    mediaUrls,
    location: rowLocation(row),
    verifiedLocal: Boolean(row.poster_verified),
    createdAt: toIsoTimestamp(row.created_at),
    author: {
      name: row.poster_name ? String(row.poster_name) : "Classified",
      verified: Boolean(row.poster_verified),
    },
    sourceModule: "classified",
    href: mixInHref("classified", String(row.id)),
    salary: row.price ? String(row.price) : undefined,
  };
}

export function civicFeedItem(row: Row) {
  const report = mapCivic(row);
  return {
    ...ENGAGEMENT_DEFAULTS,
    id: `civic:${report.id}`,
    authorId: report.userId,
    type: "civic",
    title: report.title,
    body: report.description,
    mediaUrl: report.mediaUrl,
    mediaUrls: report.mediaUrls,
    location: report.location,
    verifiedLocal: false,
    createdAt: report.createdAt,
    author: { name: report.category },
    sourceModule: "civic",
    href: mixInHref("civic", report.id),
    civicStatus: report.status,
    category: report.category,
  };
}

/** Same visibility rules as the GET /feed mix-in queries. */
async function loadVisibleFeedItem(module: ServiceModule, id: string) {
  switch (module) {
    case "job": {
      const r = await query(`SELECT * FROM jobs WHERE id = $1 AND status = 'approved'`, [id]);
      return r.rowCount ? jobFeedItem(r.rows[0]) : null;
    }
    case "event": {
      const r = await query(
        `SELECT * FROM events WHERE id = $1 AND COALESCE(hidden, false) = false`,
        [id],
      );
      return r.rowCount ? eventFeedItem(r.rows[0]) : null;
    }
    case "civic": {
      const r = await query(`SELECT * FROM civic_reports WHERE id = $1`, [id]);
      return r.rowCount ? civicFeedItem(r.rows[0]) : null;
    }
    case "alert": {
      const r = await query(
        `SELECT a.*, u.name AS author_name, u.verified AS author_verified
         FROM local_alerts a
         LEFT JOIN users u ON u.id = a.author_id
         WHERE a.id = $1 AND COALESCE(a.hidden, false) = false`,
        [id],
      );
      return r.rowCount ? alertFeedItem(r.rows[0]) : null;
    }
    case "classified": {
      const r = await query(
        `SELECT c.*, u.name AS poster_name, u.verified AS poster_verified
         FROM classifieds c
         LEFT JOIN users u ON u.id = c.posted_by
         WHERE c.id = $1 AND c.status = 'approved'`,
        [id],
      );
      return r.rowCount ? classifiedFeedItem(r.rows[0]) : null;
    }
  }
}

/**
 * Push a local-service item into open feeds right away (or pull it out when it
 * is no longer visible). `district` is only needed when the row may be gone.
 */
export async function syncServiceFeedItem(
  module: ServiceModule,
  id: string,
  opts: { created?: boolean; district?: string | null } = {},
): Promise<void> {
  try {
    const item = await loadVisibleFeedItem(module, id);
    if (item) {
      await invalidateFeedCache(item.location.district);
      if (opts.created) emitPostCreated(item);
      else emitPostUpdated(item);
      return;
    }
    await invalidateFeedCache(opts.district ?? null);
    emitPostDeleted({ postId: `${module}:${id}` });
  } catch (err) {
    console.warn(`[feed] could not sync ${module}:${id}`, err);
  }
}
