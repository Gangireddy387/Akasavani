import { query } from "../database/postgres.js";
import { mapCivic, mapEvent, mapJob, mapPost, publicUserFromRow } from "../database/mappers.js";
import { toIsoTimestamp } from "../time/isoTimestamp.js";

/** First-page-only sample cards private to the signed-in user. */
export async function loadViewerSampleFeedCards(
  userId: string,
): Promise<Record<string, unknown>[]> {
  const cards: Record<string, unknown>[] = [];

  const userRes = await query(`SELECT * FROM users WHERE id = $1`, [userId]);
  if (!userRes.rowCount) return cards;
  const author = publicUserFromRow(userRes.rows[0]);

  const posts = await query(
    `SELECT * FROM posts
     WHERE is_sample = TRUE AND author_id = $1 AND COALESCE(hidden, false) = false
     ORDER BY created_at DESC
     LIMIT 8`,
    [userId],
  );
  for (const row of posts.rows) {
    const post = mapPost(row);
    cards.push({
      ...post,
      author,
      likeCount: Number(row.like_count ?? 0),
      commentCount: Number(row.comment_count ?? 0),
      viewCount: Number(row.view_count ?? 0),
      likedByMe: false,
      likedFrom: null,
      reportedByMe: false,
      reportedFrom: null,
      myJoinStatus: null,
      isSample: true,
      sourceModule: "post",
    });
  }

  const jobs = await query(
    `SELECT * FROM jobs WHERE is_sample = TRUE AND posted_by = $1 ORDER BY created_at DESC LIMIT 3`,
    [userId],
  );
  for (const row of jobs.rows) {
    const job = mapJob(row);
    cards.push({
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
      language: "en",
      likes: [],
      comments: [],
      reportCount: 0,
      verifiedLocal: true,
      createdAt: job.createdAt,
      author: { name: job.company },
      likeCount: 0,
      commentCount: 0,
      likedByMe: false,
      isSample: true,
      sourceModule: "job",
      href: `/app/jobs?id=${encodeURIComponent(job.id)}`,
      salary: job.salary,
    });
  }

  const events = await query(
    `SELECT * FROM events WHERE is_sample = TRUE AND organizer_id = $1 AND COALESCE(hidden, false) = false ORDER BY starts_at ASC LIMIT 3`,
    [userId],
  );
  for (const row of events.rows) {
    const event = mapEvent(row);
    cards.push({
      id: `event:${event.id}`,
      authorId: event.organizerId,
      type: "event",
      title: event.title,
      body: event.description,
      mediaUrl: event.mediaUrl,
      mediaUrls: event.mediaUrls,
      location: event.location,
      language: "en",
      likes: [],
      comments: [],
      reportCount: 0,
      verifiedLocal: false,
      createdAt: event.createdAt,
      author: { name: "Event" },
      likeCount: 0,
      commentCount: 0,
      likedByMe: false,
      isSample: true,
      sourceModule: "event",
      href: `/app/events?id=${encodeURIComponent(event.id)}`,
      venue: event.venue,
      startsAt: event.startsAt,
    });
  }

  const civic = await query(
    `SELECT * FROM civic_reports WHERE is_sample = TRUE AND user_id = $1 ORDER BY created_at DESC LIMIT 3`,
    [userId],
  );
  for (const row of civic.rows) {
    const report = mapCivic(row);
    cards.push({
      id: `civic:${report.id}`,
      authorId: report.userId,
      type: "civic",
      title: report.title,
      body: report.description,
      mediaUrl: report.mediaUrl,
      mediaUrls: report.mediaUrls,
      location: report.location,
      language: "en",
      likes: [],
      comments: [],
      reportCount: 0,
      verifiedLocal: false,
      createdAt: report.createdAt,
      author: { name: report.category },
      likeCount: 0,
      commentCount: 0,
      likedByMe: false,
      isSample: true,
      sourceModule: "civic",
      href: `/app/civic?id=${encodeURIComponent(report.id)}`,
      civicStatus: report.status,
      category: report.category,
    });
  }

  try {
    const alerts = await query(
      `SELECT a.*, u.name AS author_name, u.verified AS author_verified
       FROM local_alerts a
       LEFT JOIN users u ON u.id = a.author_id
       WHERE a.is_sample = TRUE AND a.author_id = $1 AND COALESCE(a.hidden, false) = false
       ORDER BY a.created_at DESC LIMIT 3`,
      [userId],
    );
    for (const row of alerts.rows) {
      cards.push({
        id: `alert:${row.id}`,
        authorId: row.author_id ? String(row.author_id) : "",
        type: "alert",
        title: `⚠ ${String(row.title)}`,
        body: String(row.body),
        location: {
          state: String(row.state),
          district: String(row.district),
          mandal: String(row.mandal || ""),
          village: String(row.village || ""),
        },
        language: "en",
        likes: [],
        comments: [],
        reportCount: 0,
        verifiedLocal: Boolean(row.author_verified),
        createdAt: toIsoTimestamp(row.created_at),
        author: {
          name: row.author_name ? String(row.author_name) : "Local alert",
          verified: Boolean(row.author_verified),
        },
        likeCount: 0,
        commentCount: 0,
        likedByMe: false,
        isSample: true,
        sourceModule: "alert",
        href: `/app/alerts?id=${encodeURIComponent(String(row.id))}`,
        severity: String(row.severity || "info"),
        alertKind: String(row.kind || "general"),
      });
    }
  } catch {
    /* ignore */
  }

  try {
    const classifieds = await query(
      `SELECT c.*, u.name AS poster_name, u.verified AS poster_verified
       FROM classifieds c
       LEFT JOIN users u ON u.id = c.posted_by
       WHERE c.is_sample = TRUE AND c.posted_by = $1
       ORDER BY c.created_at DESC LIMIT 3`,
      [userId],
    );
    for (const row of classifieds.rows) {
      cards.push({
        id: `classified:${row.id}`,
        authorId: row.posted_by ? String(row.posted_by) : "",
        type: "classified",
        title: String(row.title),
        body: [row.price ? `₹ ${row.price}` : "", String(row.description)]
          .filter(Boolean)
          .join("\n"),
        location: {
          state: String(row.state),
          district: String(row.district),
          mandal: String(row.mandal || ""),
          village: String(row.village || ""),
        },
        language: "en",
        likes: [],
        comments: [],
        reportCount: 0,
        verifiedLocal: Boolean(row.poster_verified),
        createdAt: toIsoTimestamp(row.created_at),
        author: {
          name: row.poster_name ? String(row.poster_name) : "Classified",
          verified: Boolean(row.poster_verified),
        },
        likeCount: 0,
        commentCount: 0,
        likedByMe: false,
        isSample: true,
        sourceModule: "classified",
        href: `/app/classifieds?id=${encodeURIComponent(String(row.id))}`,
        salary: row.price ? String(row.price) : undefined,
      });
    }
  } catch {
    /* ignore */
  }

  cards.sort(
    (a, b) =>
      +new Date(String(b.createdAt || 0)) - +new Date(String(a.createdAt || 0)),
  );
  return cards;
}
