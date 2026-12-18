import { Router } from "express";
import { nanoid } from "nanoid";
import { z } from "zod";
import { query } from "../../shared/database/postgres.js";
import {
  mapCivic,
  mapEvent,
  mapJob,
  mapLiveSession,
  mapPost,
  publicUserFromRow,
} from "../../shared/database/mappers.js";
import {
  optionalAuth,
  requireAuth,
  type AuthRequest,
} from "../../shared/middleware/auth.middleware.js";
import {
  emitLiveEnded,
  emitLiveJoinRequest,
  emitLiveJoinStatus,
  emitLiveStarted,
  emitPostCommented,
  emitPostCreated,
  emitPostDeleted,
  emitPostLiked,
  emitPostReported,
  emitPostUpdated,
} from "../../shared/realtime/socket.js";
import type { LiveJoinRequest } from "../../shared/types/models.js";

const router = Router();

const actionLocationSchema = z
  .object({
    lat: z.number().optional(),
    lng: z.number().optional(),
    label: z.string().optional(),
  })
  .optional();

async function enrichPost(postId: string, viewerId?: string) {
  const postRes = await query(`SELECT * FROM posts WHERE id = $1`, [postId]);
  if (!postRes.rowCount) return null;
  const row = postRes.rows[0];

  const likes = await query<{
    user_id: string;
    location_label: string | null;
    lat: number | null;
    lng: number | null;
    created_at: string;
    name: string;
  }>(
    `SELECT pl.user_id, pl.location_label, pl.lat, pl.lng, pl.created_at, u.name
     FROM post_likes pl
     JOIN users u ON u.id = pl.user_id
     WHERE pl.post_id = $1
     ORDER BY pl.created_at DESC NULLS LAST`,
    [postId],
  );

  const comments = await query(
    `SELECT c.id, c.author_id, c.body, c.created_at, u.name AS author_name
     FROM post_comments c
     LEFT JOIN users u ON u.id = c.author_id
     WHERE c.post_id = $1
     ORDER BY c.created_at ASC`,
    [postId],
  );
  const author = await query(`SELECT * FROM users WHERE id = $1`, [row.author_id]);

  const myLike = viewerId ? likes.rows.find((l) => l.user_id === viewerId) : undefined;
  const likeIds = likes.rows.map((l) => l.user_id);

  const recentAppreciations = likes.rows
    .filter((l) => l.location_label)
    .slice(0, 3)
    .map((l) => ({
      label: String(l.location_label),
      lat: l.lat != null ? Number(l.lat) : null,
      lng: l.lng != null ? Number(l.lng) : null,
      userName: l.name,
      createdAt: l.created_at ? new Date(String(l.created_at)).toISOString() : undefined,
    }));

  let reportedByMe = false;
  let reportedFrom = null as null | {
    label: string;
    lat?: number | null;
    lng?: number | null;
    createdAt?: string;
  };

  if (viewerId) {
    const report = await query(
      `SELECT location_label, lat, lng, created_at FROM post_reports WHERE post_id = $1 AND user_id = $2`,
      [postId, viewerId],
    );
    if (report.rowCount) {
      reportedByMe = true;
      const r = report.rows[0];
      reportedFrom = {
        label: String(r.location_label || "Unknown location"),
        lat: r.lat != null ? Number(r.lat) : null,
        lng: r.lng != null ? Number(r.lng) : null,
        createdAt: new Date(String(r.created_at)).toISOString(),
      };
    }
  }

  const post = mapPost(row, {
    likes: likeIds,
    comments: comments.rows.map((c) => ({
      id: String(c.id),
      authorId: String(c.author_id),
      body: String(c.body),
      createdAt: new Date(String(c.created_at)).toISOString(),
      author: c.author_name ? { name: String(c.author_name) } : null,
    })),
  });

  let myJoinStatus: string | null = null;
  let joinPendingCount = 0;
  let approvedJoiners: { id: string; name: string }[] = [];
  const postType = String(row.type || "");
  const isLiveType = postType === "live" || postType === "press_meet";
  const isOnAir = isLiveType && !row.media_url && !row.live_ended;

  if (isLiveType) {
    try {
      if (viewerId) {
        const mine = await query(
          `SELECT status FROM live_join_requests WHERE post_id = $1 AND requester_id = $2`,
          [postId, viewerId],
        );
        if (mine.rowCount) myJoinStatus = String(mine.rows[0].status);
      }
      const pending = await query(
        `SELECT COUNT(*)::int AS c FROM live_join_requests WHERE post_id = $1 AND status = 'pending'`,
        [postId],
      );
      joinPendingCount = Number(pending.rows[0]?.c || 0);
      const joiners = await query(
        `SELECT u.id, u.name
         FROM live_join_requests j
         JOIN users u ON u.id = j.requester_id
         WHERE j.post_id = $1 AND j.status = 'approved'
         ORDER BY j.reviewed_at ASC NULLS LAST
         LIMIT 12`,
        [postId],
      );
      approvedJoiners = joiners.rows.map((j) => ({
        id: String(j.id),
        name: String(j.name),
      }));
    } catch {
      /* table may be missing until migrate */
    }
  }

  return {
    ...post,
    author: author.rowCount ? publicUserFromRow(author.rows[0]) : null,
    likeCount: likeIds.length,
    commentCount: comments.rowCount ?? 0,
    likedByMe: Boolean(myLike),
    likedFrom: myLike?.location_label
      ? {
          label: String(myLike.location_label),
          lat: myLike.lat != null ? Number(myLike.lat) : null,
          lng: myLike.lng != null ? Number(myLike.lng) : null,
          createdAt: myLike.created_at
            ? new Date(String(myLike.created_at)).toISOString()
            : undefined,
        }
      : null,
    recentAppreciations,
    reportedByMe,
    reportedFrom,
    isOnAir,
    myJoinStatus,
    joinPendingCount,
    approvedJoiners,
  };
}

function mapJoinRequest(row: Record<string, unknown>): LiveJoinRequest {
  return {
    id: String(row.id),
    postId: String(row.post_id),
    requesterId: String(row.requester_id),
    hostId: String(row.host_id),
    status: row.status as LiveJoinRequest["status"],
    note: row.note ? String(row.note) : undefined,
    createdAt: new Date(String(row.created_at)).toISOString(),
    reviewedAt: row.reviewed_at ? new Date(String(row.reviewed_at)).toISOString() : undefined,
    requesterName: row.requester_name ? String(row.requester_name) : undefined,
    requesterPhone: row.requester_phone ? String(row.requester_phone) : undefined,
  };
}

/** Reject leftover join requests when a live ends and notify requesters */
async function closeLiveJoinRequests(postId: string) {
  try {
    const pending = await query(
      `UPDATE live_join_requests
       SET status = 'rejected', reviewed_at = NOW()
       WHERE post_id = $1 AND status = 'pending'
       RETURNING *`,
      [postId],
    );
    for (const row of pending.rows) {
      const userRes = await query(`SELECT name, phone FROM users WHERE id = $1`, [
        row.requester_id,
      ]);
      emitLiveJoinStatus(
        mapJoinRequest({
          ...row,
          requester_name: userRes.rows[0]?.name,
          requester_phone: userRes.rows[0]?.phone,
        }),
      );
    }
  } catch {
    /* table may be missing until migrate */
  }
}

function locationClauses(
  district?: unknown,
  mandal?: unknown,
): { sql: string; params: unknown[] } {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (typeof district === "string" && district) {
    params.push(district);
    clauses.push(`LOWER(district) = LOWER($${params.length})`);
  }
  if (typeof mandal === "string" && mandal) {
    params.push(mandal);
    clauses.push(`LOWER(mandal) = LOWER($${params.length})`);
  }
  return {
    sql: clauses.length ? `WHERE ${clauses.join(" AND ")}` : "",
    params,
  };
}

router.get("/", optionalAuth, async (req: AuthRequest, res) => {
  const { district, mandal, type, q, circleId } = req.query;
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (typeof district === "string" && district) {
    params.push(district);
    clauses.push(`LOWER(district) = LOWER($${params.length})`);
  }
  if (typeof mandal === "string" && mandal) {
    params.push(mandal);
    clauses.push(`LOWER(mandal) = LOWER($${params.length})`);
  }
  if (typeof type === "string" && type) {
    params.push(type);
    clauses.push(`type = $${params.length}`);
  }
  if (typeof circleId === "string" && circleId) {
    params.push(circleId);
    clauses.push(`circle_id = $${params.length}`);
  }
  if (typeof q === "string" && q.trim()) {
    params.push(`%${q.trim()}%`);
    clauses.push(`(title ILIKE $${params.length} OR body ILIKE $${params.length})`);
  }

  clauses.push(`COALESCE(hidden, false) = false`);
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const rows = await query(
    `SELECT id FROM posts ${where} ORDER BY created_at DESC LIMIT 80`,
    params,
  );

  const posts: Record<string, unknown>[] = [];
  const typeFilter = typeof type === "string" && type ? type : "";
  const includePosts = !typeFilter || !["job", "event", "civic"].includes(typeFilter);

  if (includePosts) {
    for (const row of rows.rows) {
      const enriched = await enrichPost(String(row.id), req.userId);
      if (enriched) {
        posts.push({
          ...enriched,
          sourceModule: "post",
        });
      }
    }
  }

  // Mix local Jobs / Events / Civic into the same Way2News-style feed
  const wantJobs = !typeFilter || typeFilter === "job";
  const wantEvents = !typeFilter || typeFilter === "event";
  const wantCivic = !typeFilter || typeFilter === "civic";
  const loc = locationClauses(district, mandal);

  if (wantJobs && !circleId) {
    try {
      const jobWhere = loc.sql
        ? `${loc.sql} AND jobs.status = 'approved'`
        : `WHERE jobs.status = 'approved'`;
      const jobRows = await query(
        `SELECT * FROM jobs ${jobWhere} ORDER BY created_at DESC LIMIT 40`,
        loc.params,
      );
      for (const row of jobRows.rows) {
        const job = mapJob(row);
        if (typeof q === "string" && q.trim()) {
          const hay = `${job.title} ${job.company} ${job.description}`.toLowerCase();
          if (!hay.includes(q.trim().toLowerCase())) continue;
        }
        posts.push({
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
          sourceModule: "job",
          href: "/app/jobs",
          salary: job.salary,
        });
      }
    } catch {
      /* jobs.status may be missing on older DBs — skip mix-in */
    }
  }

  if (wantEvents && !circleId) {
    const eventRows = await query(
      `SELECT * FROM events ${loc.sql} ORDER BY created_at DESC LIMIT 40`,
      loc.params,
    );
    for (const row of eventRows.rows) {
      const event = mapEvent(row);
      if (typeof q === "string" && q.trim()) {
        const hay = `${event.title} ${event.venue} ${event.description}`.toLowerCase();
        if (!hay.includes(q.trim().toLowerCase())) continue;
      }
      posts.push({
        id: `event:${event.id}`,
        authorId: event.organizerId,
        type: "event",
        title: event.title,
        body: [`Venue: ${event.venue}`, event.description].join("\n"),
        mediaUrl: event.mediaUrl,
        mediaUrls: event.mediaUrls,
        location: event.location,
        language: "en",
        likes: [],
        comments: [],
        reportCount: 0,
        verifiedLocal: true,
        createdAt: event.createdAt,
        author: { name: "Local event" },
        likeCount: 0,
        commentCount: 0,
        likedByMe: false,
        sourceModule: "event",
        href: "/app/events",
        venue: event.venue,
        startsAt: event.startsAt,
      });
    }
  }

  if (wantCivic && !circleId) {
    const civicRows = await query(
      `SELECT * FROM civic_reports ${loc.sql} ORDER BY created_at DESC LIMIT 40`,
      loc.params,
    );
    for (const row of civicRows.rows) {
      const report = mapCivic(row);
      if (typeof q === "string" && q.trim()) {
        const hay = `${report.title} ${report.category} ${report.description}`.toLowerCase();
        if (!hay.includes(q.trim().toLowerCase())) continue;
      }
      posts.push({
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
        sourceModule: "civic",
        href: "/app/civic",
        civicStatus: report.status,
        category: report.category,
      });
    }
  }

  // Approved / live press meets & broadcasts (merged with local feed)
  if ((!typeFilter || typeFilter === "live" || typeFilter === "press_meet") && !circleId) {
    try {
      const liveClauses = [
        `s.status IN ('approved', 'live')`,
        `s.scheduled_at >= NOW() - INTERVAL '6 hours'`,
      ];
      const liveParams: unknown[] = [];
      if (typeof district === "string" && district) {
        liveParams.push(district);
        liveClauses.push(`LOWER(s.district) = LOWER($${liveParams.length})`);
      }
      if (typeof mandal === "string" && mandal) {
        liveParams.push(mandal);
        liveClauses.push(`LOWER(s.mandal) = LOWER($${liveParams.length})`);
      }
      const liveRows = await query(
        `SELECT s.*, u.name AS host_name
         FROM live_sessions s
         LEFT JOIN users u ON u.id = s.host_id
         WHERE ${liveClauses.join(" AND ")}
         ORDER BY CASE WHEN s.status = 'live' THEN 0 ELSE 1 END, s.scheduled_at ASC
         LIMIT 40`,
        liveParams,
      );
      for (const row of liveRows.rows) {
        const session = mapLiveSession(row);
        if (typeof q === "string" && q.trim()) {
          const hay = `${session.title} ${session.description} ${session.kind}`.toLowerCase();
          if (!hay.includes(q.trim().toLowerCase())) continue;
        }
        const kindLabel = session.kind === "press_meet" ? "Press meet" : "Live";
        posts.push({
          id: `live:${session.id}`,
          authorId: session.hostId,
          type: session.kind,
          title: session.title,
          body: [
            session.description,
            `${kindLabel} · ${new Date(session.scheduledAt).toLocaleString()}`,
            session.status === "live" ? "On air now" : "Scheduled — waiting to start",
          ]
            .filter(Boolean)
            .join("\n"),
          mediaUrl: session.mediaUrl,
          location: session.location,
          language: "en",
          likes: [],
          comments: [],
          reportCount: 0,
          verifiedLocal: true,
          createdAt:
            session.status === "live" ? session.startedAt || session.createdAt : session.scheduledAt,
          author: { name: session.hostName || kindLabel },
          likeCount: 0,
          commentCount: 0,
          likedByMe: false,
          sourceModule: "live",
          href: "/app",
          startsAt: session.scheduledAt,
          civicStatus: session.status,
          category: session.kind,
        });
      }
    } catch {
      /* live_sessions missing until migrate — skip mix-in */
    }
  }

  posts.sort(
    (a, b) =>
      +new Date(String(b.createdAt || 0)) - +new Date(String(a.createdAt || 0)),
  );

  res.json({ posts: posts.slice(0, 100) });
});

const mediaPath = z
  .string()
  .url()
  .or(z.string().regex(/^\/uploads\/[A-Za-z0-9._-]+$/));

const createSchema = z.object({
  title: z.string().min(3),
  body: z.string().min(3),
  type: z
    .enum(["news", "incident", "job", "event", "civic", "general", "video", "live", "press_meet"])
    .default("general"),
  circleId: z.string().optional(),
  mediaUrl: mediaPath.optional(),
  mediaUrls: z.array(mediaPath).max(6).optional(),
  language: z.enum(["en", "te", "hi"]).default("en"),
});

const POSTING_ROLES = new Set(["reporter", "admin", "super_admin", "politician"]);

router.post("/", requireAuth, async (req: AuthRequest, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const userRes = await query(`SELECT * FROM users WHERE id = $1`, [req.userId]);
  if (!userRes.rowCount) return res.status(404).json({ error: "User not found" });
  const user = userRes.rows[0];
  const role = String(user.role || "citizen");
  if (!POSTING_ROLES.has(role)) {
    return res.status(403).json({
      error: "Only reporters and admins can publish to the feed. Ask a super admin for access.",
    });
  }

  const postType = parsed.data.type;
  if (role === "politician" && (postType === "live" || postType === "press_meet")) {
    return res.status(403).json({
      error:
        "Politicians must schedule Live / Press meet at least 5 minutes ahead and get admin approval first.",
    });
  }
  const mediaUrls = Array.from(
    new Set(
      [
        ...(parsed.data.mediaUrls || []),
        ...(parsed.data.mediaUrl ? [parsed.data.mediaUrl] : []),
      ].filter(Boolean),
    ),
  ).slice(0, 6);
  const primaryMedia = mediaUrls[0] || null;

  // Live can start on the feed before media is attached; video still needs a file.
  if (postType === "video" && !primaryMedia) {
    return res.status(400).json({ error: "Video posts need a video file." });
  }

  const id = nanoid();
  const verifiedLocal =
    Boolean(user.verified) ||
    role === "reporter" ||
    role === "admin" ||
    role === "super_admin";

  await query(
    `INSERT INTO posts
      (id, author_id, circle_id, type, title, body, media_url, media_urls, state, district, mandal, village, language, verified_local)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13,$14)`,
    [
      id,
      user.id,
      parsed.data.circleId || null,
      postType,
      parsed.data.title,
      parsed.data.body,
      primaryMedia,
      JSON.stringify(mediaUrls),
      user.state,
      user.district,
      user.mandal,
      user.village,
      parsed.data.language,
      verifiedLocal,
    ],
  );

  const post = await enrichPost(id, req.userId);

  if (post) {
    emitPostCreated(post);
  }

  if (
    post &&
    (postType === "live" || postType === "press_meet") &&
    !parsed.data.mediaUrl
  ) {
    emitLiveStarted({
      postId: id,
      title: parsed.data.title,
      body: parsed.data.body,
      type: postType,
      hostId: String(user.id),
      hostName: String(user.name || "Reporter"),
      district: String(user.district || ""),
      createdAt: new Date().toISOString(),
      isOnAir: true,
    });
  }

  res.status(201).json({ post });
});

const mediaPatchSchema = z.object({
  mediaUrl: z
    .string()
    .url()
    .or(z.string().regex(/^\/uploads\/[A-Za-z0-9._-]+$/)),
  title: z.string().min(3).optional(),
  body: z.string().min(3).optional(),
});

/** Author attaches camera clip after going live on the feed */
router.patch("/:id/media", requireAuth, async (req: AuthRequest, res) => {
  const parsed = mediaPatchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "mediaUrl is required" });

  const postId = String(req.params.id);
  const postRes = await query(
    `SELECT id, author_id, type, district, live_ended FROM posts WHERE id = $1`,
    [postId],
  );
  if (!postRes.rowCount) return res.status(404).json({ error: "Post not found" });
  if (String(postRes.rows[0].author_id) !== req.userId) {
    return res.status(403).json({ error: "Only the author can update this post" });
  }

  const row = postRes.rows[0];
  const type = String(row.type || "");
  const isLiveType = type === "live" || type === "press_meet";

  await query(
    `UPDATE posts
     SET media_url = $2,
         title = COALESCE($3, title),
         body = COALESCE($4, body),
         live_ended = CASE WHEN $5 THEN TRUE ELSE live_ended END
     WHERE id = $1`,
    [
      postId,
      parsed.data.mediaUrl,
      parsed.data.title || null,
      parsed.data.body || null,
      isLiveType,
    ],
  );

  const post = await enrichPost(postId, req.userId);
  if (isLiveType && !row.live_ended) {
    await closeLiveJoinRequests(postId);
    emitLiveEnded({
      postId,
      hostId: String(row.author_id),
      district: String(row.district || ""),
    });
  }
  if (post) emitPostUpdated(post);
  res.json({ post });
});

/** Host marks live as ended (before optionally sharing the clip) */
router.post("/:id/end-live", requireAuth, async (req: AuthRequest, res) => {
  const postId = String(req.params.id);
  const postRes = await query(
    `SELECT id, author_id, type, district, media_url, live_ended FROM posts WHERE id = $1`,
    [postId],
  );
  if (!postRes.rowCount) return res.status(404).json({ error: "Post not found" });
  const row = postRes.rows[0];
  if (String(row.author_id) !== req.userId) {
    return res.status(403).json({ error: "Only the host can end this live" });
  }
  const type = String(row.type || "");
  if (type !== "live" && type !== "press_meet") {
    return res.status(400).json({ error: "Not a live post" });
  }

  if (!row.live_ended) {
    await query(`UPDATE posts SET live_ended = TRUE WHERE id = $1`, [postId]);
    await closeLiveJoinRequests(postId);
    emitLiveEnded({
      postId,
      hostId: String(row.author_id),
      district: String(row.district || ""),
    });
  }

  const post = await enrichPost(postId, req.userId);
  if (post) emitPostUpdated(post);
  res.json({ post, message: "Live ended" });
});

/** Author or admin removes a feed post (including live / old posts) */
router.delete("/:id", requireAuth, async (req: AuthRequest, res) => {
  const postId = String(req.params.id);
  if (postId.includes(":")) {
    return res.status(400).json({ error: "Delete this item from its own module" });
  }

  const postRes = await query(
    `SELECT id, author_id, type, district, live_ended FROM posts WHERE id = $1`,
    [postId],
  );
  if (!postRes.rowCount) return res.status(404).json({ error: "Post not found" });
  const row = postRes.rows[0];

  const actorRes = await query(`SELECT role FROM users WHERE id = $1`, [req.userId]);
  const role = String(actorRes.rows[0]?.role || "citizen");
  const isAuthor = String(row.author_id) === req.userId;
  const isAdmin = role === "admin" || role === "super_admin";
  if (!isAuthor && !isAdmin) {
    return res.status(403).json({ error: "Only the author or an admin can delete this post" });
  }

  const type = String(row.type || "");
  if ((type === "live" || type === "press_meet") && !row.live_ended) {
    await closeLiveJoinRequests(postId);
    emitLiveEnded({
      postId,
      hostId: String(row.author_id),
      district: String(row.district || ""),
    });
  }

  await query(`DELETE FROM posts WHERE id = $1`, [postId]);
  emitPostDeleted({ postId });
  res.json({ ok: true, postId });
});

router.post("/:id/like", requireAuth, async (req: AuthRequest, res) => {
  const postId = String(req.params.id);
  const location = actionLocationSchema.parse(req.body.location);

  const exists = await query(`SELECT id FROM posts WHERE id = $1`, [postId]);
  if (!exists.rowCount) return res.status(404).json({ error: "Post not found" });

  const liked = await query(
    `SELECT 1 FROM post_likes WHERE post_id = $1 AND user_id = $2`,
    [postId, req.userId],
  );

  if (liked.rowCount) {
    await query(`DELETE FROM post_likes WHERE post_id = $1 AND user_id = $2`, [
      postId,
      req.userId,
    ]);
  } else {
    await query(
      `INSERT INTO post_likes (post_id, user_id, lat, lng, location_label, created_at)
       VALUES ($1,$2,$3,$4,$5,NOW())`,
      [
        postId,
        req.userId,
        location?.lat ?? null,
        location?.lng ?? null,
        location?.label || null,
      ],
    );
  }

  const nowLiked = !liked.rowCount;
  const enriched = await enrichPost(postId, req.userId);
  emitPostLiked({
    postId,
    userId: String(req.userId),
    liked: nowLiked,
    likeCount: enriched?.likeCount ?? 0,
    recentAppreciations: enriched?.recentAppreciations ?? [],
  });
  res.json({
    likedByMe: nowLiked,
    likeCount: enriched?.likeCount ?? 0,
    likedFrom: enriched?.likedFrom ?? null,
    recentAppreciations: enriched?.recentAppreciations ?? [],
  });
});

router.post("/:id/comments", requireAuth, async (req: AuthRequest, res) => {
  const body = String(req.body.body || "").trim();
  if (body.length < 1) return res.status(400).json({ error: "Comment required" });

  const postId = String(req.params.id);
  const exists = await query(`SELECT id FROM posts WHERE id = $1`, [postId]);
  if (!exists.rowCount) return res.status(404).json({ error: "Post not found" });

  const id = nanoid();
  await query(
    `INSERT INTO post_comments (id, post_id, author_id, body) VALUES ($1,$2,$3,$4)`,
    [id, postId, req.userId, body],
  );

  const author = await query(`SELECT * FROM users WHERE id = $1`, [req.userId]);
  const countRes = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM post_comments WHERE post_id = $1`,
    [postId],
  );
  const comment = {
    id,
    authorId: req.userId,
    body,
    createdAt: new Date().toISOString(),
    author: author.rowCount ? publicUserFromRow(author.rows[0]) : null,
  };
  const commentCount = Number(countRes.rows[0]?.count || 0);
  emitPostCommented({ postId, comment, commentCount });
  res.status(201).json({ comment, commentCount });
});

router.post("/:id/report", requireAuth, async (req: AuthRequest, res) => {
  const postId = String(req.params.id);
  const location = actionLocationSchema.parse(req.body.location);
  const reason = String(req.body.reason || "").trim() || null;

  const exists = await query(`SELECT id FROM posts WHERE id = $1`, [postId]);
  if (!exists.rowCount) return res.status(404).json({ error: "Post not found" });

  const already = await query(
    `SELECT id FROM post_reports WHERE post_id = $1 AND user_id = $2`,
    [postId, req.userId],
  );
  if (already.rowCount) {
    const enriched = await enrichPost(postId, req.userId);
    return res.json({
      ok: true,
      message: "You already reported this post.",
      reportedFrom: enriched?.reportedFrom ?? null,
    });
  }

  await query(
    `INSERT INTO post_reports (id, post_id, user_id, lat, lng, location_label, reason)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [
      nanoid(),
      postId,
      req.userId,
      location?.lat ?? null,
      location?.lng ?? null,
      location?.label || null,
      reason,
    ],
  );
  await query(`UPDATE posts SET report_count = report_count + 1 WHERE id = $1`, [postId]);

  const enriched = await enrichPost(postId, req.userId);
  emitPostReported({
    postId,
    reportCount: Number(enriched?.reportCount ?? 0),
  });
  res.json({
    ok: true,
    message: "Thanks — our team will review this post.",
    reportedFrom: enriched?.reportedFrom ?? null,
  });
});

/** Viewer asks to join an on-air live */
router.post("/:id/join-request", requireAuth, async (req: AuthRequest, res) => {
  const postId = String(req.params.id);
  const note = String(req.body.note || "").trim().slice(0, 200) || null;

  const postRes = await query(
    `SELECT id, author_id, type, media_url, live_ended FROM posts WHERE id = $1`,
    [postId],
  );
  if (!postRes.rowCount) return res.status(404).json({ error: "Post not found" });
  const post = postRes.rows[0];
  const type = String(post.type || "");
  if (type !== "live" && type !== "press_meet") {
    return res.status(400).json({ error: "Join requests are only for live posts" });
  }
  if (post.media_url || post.live_ended) {
    return res.status(400).json({ error: "This live has already ended" });
  }
  if (String(post.author_id) === req.userId) {
    return res.status(400).json({ error: "You are already the host" });
  }

  const existing = await query(
    `SELECT * FROM live_join_requests WHERE post_id = $1 AND requester_id = $2`,
    [postId, req.userId],
  );
  if (existing.rowCount) {
    const cur = mapJoinRequest(existing.rows[0]);
    if (cur.status === "pending" || cur.status === "approved") {
      return res.json({ request: cur, message: `Already ${cur.status}` });
    }
    const updated = await query(
      `UPDATE live_join_requests
       SET status = 'pending', note = $2, reviewed_at = NULL, created_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [cur.id, note],
    );
    const userRes = await query(`SELECT name, phone FROM users WHERE id = $1`, [req.userId]);
    const request = mapJoinRequest({
      ...updated.rows[0],
      requester_name: userRes.rows[0]?.name,
      requester_phone: userRes.rows[0]?.phone,
    });
    emitLiveJoinRequest(request);
    return res.json({ request, message: "Join request sent to the host" });
  }

  const id = nanoid();
  await query(
    `INSERT INTO live_join_requests (id, post_id, requester_id, host_id, status, note)
     VALUES ($1,$2,$3,$4,'pending',$5)`,
    [id, postId, req.userId, post.author_id, note],
  );
  const userRes = await query(`SELECT name, phone FROM users WHERE id = $1`, [req.userId]);
  const request = mapJoinRequest({
    id,
    post_id: postId,
    requester_id: req.userId,
    host_id: post.author_id,
    status: "pending",
    note,
    created_at: new Date().toISOString(),
    requester_name: userRes.rows[0]?.name,
    requester_phone: userRes.rows[0]?.phone,
  });
  emitLiveJoinRequest(request);
  res.status(201).json({ request, message: "Join request sent to the host" });
});

router.get("/:id/join-requests", requireAuth, async (req: AuthRequest, res) => {
  const postId = String(req.params.id);
  const postRes = await query(`SELECT author_id FROM posts WHERE id = $1`, [postId]);
  if (!postRes.rowCount) return res.status(404).json({ error: "Post not found" });
  const hostId = String(postRes.rows[0].author_id);
  const isHost = hostId === req.userId;

  const rows = isHost
    ? await query(
        `SELECT j.*, u.name AS requester_name, u.phone AS requester_phone
         FROM live_join_requests j
         JOIN users u ON u.id = j.requester_id
         WHERE j.post_id = $1
         ORDER BY
           CASE j.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,
           j.created_at ASC`,
        [postId],
      )
    : await query(
        `SELECT j.*, u.name AS requester_name, u.phone AS requester_phone
         FROM live_join_requests j
         JOIN users u ON u.id = j.requester_id
         WHERE j.post_id = $1 AND j.requester_id = $2`,
        [postId, req.userId],
      );

  res.json({ requests: rows.rows.map((r) => mapJoinRequest(r)), isHost });
});

const joinStatusSchema = z.object({
  status: z.enum(["approved", "rejected"]),
});

router.patch("/:id/join-requests/:requestId", requireAuth, async (req: AuthRequest, res) => {
  const parsed = joinStatusSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid status" });

  const postId = String(req.params.id);
  const requestId = String(req.params.requestId);

  const postRes = await query(
    `SELECT author_id, media_url, type, live_ended FROM posts WHERE id = $1`,
    [postId],
  );
  if (!postRes.rowCount) return res.status(404).json({ error: "Post not found" });
  if (String(postRes.rows[0].author_id) !== req.userId) {
    return res.status(403).json({ error: "Only the host can approve join requests" });
  }
  if (postRes.rows[0].media_url || postRes.rows[0].live_ended) {
    return res.status(400).json({ error: "This live has already ended" });
  }

  const result = await query(
    `UPDATE live_join_requests
     SET status = $2, reviewed_at = NOW()
     WHERE id = $1 AND post_id = $3 AND status = 'pending'
     RETURNING *`,
    [requestId, parsed.data.status, postId],
  );
  if (!result.rowCount) return res.status(404).json({ error: "Pending request not found" });

  const userRes = await query(`SELECT name, phone FROM users WHERE id = $1`, [
    result.rows[0].requester_id,
  ]);
  const request = mapJoinRequest({
    ...result.rows[0],
    requester_name: userRes.rows[0]?.name,
    requester_phone: userRes.rows[0]?.phone,
  });
  emitLiveJoinStatus(request);
  res.json({ request });
});

export default router;
