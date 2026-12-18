import { nanoid } from "nanoid";
import { query } from "../database/postgres.js";
import { invalidateFeedCache } from "../cache/feedCache.js";

type Loc = {
  state: string;
  district: string;
  mandal: string;
  village: string;
};

function placeLabel(loc: Loc) {
  return [loc.village, loc.mandal, loc.district].filter(Boolean).join(", ") || loc.district;
}

async function alreadyHasSamples(userId: string) {
  const found = await query(
    `SELECT 1 FROM posts WHERE author_id = $1 AND is_sample = TRUE LIMIT 1`,
    [userId],
  );
  return Boolean(found.rowCount);
}

/** Insert a small private tour pack for one user in their locality. */
export async function seedSampleDataForUser(
  userId: string,
  loc: Loc,
  opts?: { force?: boolean },
): Promise<{ seeded: boolean; reason?: string }> {
  const user = await query(
    `SELECT sample_data_active, sample_data_cleared, role, district FROM users WHERE id = $1`,
    [userId],
  );
  if (!user.rowCount) return { seeded: false, reason: "user_missing" };

  const role = String(user.rows[0].role || "");
  const isAdmin = role === "admin" || role === "super_admin";
  // Admins skip auto-seed on login; they can still load samples explicitly (force).
  if (isAdmin && !opts?.force) {
    return { seeded: false, reason: "admin_skip" };
  }
  if (!String(loc.district || user.rows[0].district || "").trim()) {
    return { seeded: false, reason: "no_district" };
  }

  if (opts?.force) {
    await clearSampleDataForUser(userId, { keepFlag: true });
  } else {
    if (user.rows[0].sample_data_cleared) {
      return { seeded: false, reason: "cleared" };
    }
    if (user.rows[0].sample_data_active || (await alreadyHasSamples(userId))) {
      await query(`UPDATE users SET sample_data_active = TRUE WHERE id = $1`, [userId]);
      return { seeded: false, reason: "already_active" };
    }
  }

  const place = placeLabel(loc);
  const now = Date.now();
  const language = "en";

  const circleId = nanoid();
  await query(
    `INSERT INTO circles
      (id, name, description, category, member_count, verified, region, is_sample, sample_owner_id)
     VALUES ($1,$2,$3,'community',1,false,$4,TRUE,$5)`,
    [
      circleId,
      `${loc.village || loc.mandal || loc.district} Neighbours (sample)`,
      "Sample circle so you can try joining local communities. Remove sample data anytime.",
      [loc.village || loc.mandal, loc.district].filter(Boolean).join(", ") ||
        loc.district,
      userId,
    ],
  );
  await query(
    `INSERT INTO user_circles (user_id, circle_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
    [userId, circleId],
  );

  const posts = [
    {
      type: "news",
      title: `Welcome to your local feed — ${place}`,
      body: "This is sample news so you can explore Akasavani. Tap Publish when you have a real update from your area. Remove sample data from the banner or Profile when you are ready.",
      hoursAgo: 2,
      verified: true,
    },
    {
      type: "incident",
      title: "Sample: street light out near the school gate",
      body: "Example incident post. In real life, neighbours use this to flag safety issues with a short note and optional photo.",
      hoursAgo: 8,
      verified: false,
    },
    {
      type: "general",
      title: "Sample: weekend market timings",
      body: "Example community update. Share festivals, water schedules, or exam notices for people nearby.",
      hoursAgo: 26,
      verified: false,
    },
  ];

  for (const p of posts) {
    const id = nanoid();
    const created = new Date(now - p.hoursAgo * 3600_000).toISOString();
    await query(
      `INSERT INTO posts
        (id, author_id, circle_id, type, title, body, state, district, mandal, village,
         language, verified_local, is_sample, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,TRUE,$13)`,
      [
        id,
        userId,
        circleId,
        p.type,
        p.title,
        p.body,
        loc.state,
        loc.district,
        loc.mandal || "",
        loc.village || "",
        language,
        p.verified,
        created,
      ],
    );
  }

  const jobId = nanoid();
  await query(
    `INSERT INTO jobs
      (id, title, company, salary, description, status, state, district, mandal, village,
       posted_by, is_sample, created_at)
     VALUES ($1,$2,$3,$4,$5,'approved',$6,$7,$8,$9,$10,TRUE,NOW() - INTERVAL '5 hours')`,
    [
      jobId,
      "Sample: shop assistant (part-time)",
      `${loc.mandal || loc.district} Local Mart`,
      "₹10,000 – ₹14,000",
      "Example job listing for your area. Real openings appear here after they are posted and approved.",
      loc.state,
      loc.district,
      loc.mandal || "",
      loc.village || "",
      userId,
    ],
  );

  const eventId = nanoid();
  await query(
    `INSERT INTO events
      (id, title, description, venue, starts_at, state, district, mandal, village,
       organizer_id, is_sample, created_at)
     VALUES ($1,$2,$3,$4,NOW() + INTERVAL '3 days',$5,$6,$7,$8,$9,TRUE,NOW() - INTERVAL '3 hours')`,
    [
      eventId,
      "Sample: gram sabha open forum",
      "Example event. Use Events to announce meetings, melas, and local gatherings.",
      `${loc.village || loc.mandal || "Village"} community hall`,
      loc.state,
      loc.district,
      loc.mandal || "",
      loc.village || "",
      userId,
    ],
  );

  const civicId = nanoid();
  await query(
    `INSERT INTO civic_reports
      (id, user_id, category, title, description, state, district, mandal, village,
       status, is_sample, created_at)
     VALUES ($1,$2,'roads',$3,$4,$5,$6,$7,$8,'open',TRUE,NOW() - INTERVAL '12 hours')`,
    [
      civicId,
      userId,
      "Sample: potholes on the main approach road",
      "Example civic report. Neighbours raise roads, water, power, and sanitation issues here.",
      loc.state,
      loc.district,
      loc.mandal || "",
      loc.village || "",
    ],
  );

  const alertId = nanoid();
  await query(
    `INSERT INTO local_alerts
      (id, title, body, kind, severity, state, district, mandal, village,
       author_id, is_sample, created_at)
     VALUES ($1,$2,$3,'water','warning',$4,$5,$6,$7,$8,TRUE,NOW() - INTERVAL '1 hour')`,
    [
      alertId,
      "Sample: water supply pause tomorrow 10am–2pm",
      "Example alert. Reporters and admins publish urgent notices for your district.",
      loc.state,
      loc.district,
      loc.mandal || "",
      loc.village || "",
      userId,
    ],
  );

  const classifiedId = nanoid();
  await query(
    `INSERT INTO classifieds
      (id, title, price, category, description, status, state, district, mandal, village,
       posted_by, is_sample, created_at)
     VALUES ($1,$2,$3,'goods',$4,'approved',$5,$6,$7,$8,$9,TRUE,NOW() - INTERVAL '6 hours')`,
    [
      classifiedId,
      "Sample: used study table for sale",
      "₹1,500",
      "Example classified. Buy and sell locally — remove sample data when you start posting real listings.",
      loc.state,
      loc.district,
      loc.mandal || "",
      loc.village || "",
      userId,
    ],
  );

  await query(
    `UPDATE users
     SET sample_data_active = TRUE,
         sample_data_cleared = FALSE
     WHERE id = $1`,
    [userId],
  );

  await invalidateFeedCache(loc.district);
  return { seeded: true };
}

export async function clearSampleDataForUser(
  userId: string,
  opts?: { keepFlag?: boolean },
): Promise<{ cleared: boolean }> {
  const districtRes = await query(`SELECT district FROM users WHERE id = $1`, [userId]);
  const district = districtRes.rows[0] ? String(districtRes.rows[0].district || "") : "";

  await query(`DELETE FROM posts WHERE is_sample = TRUE AND author_id = $1`, [userId]);
  await query(`DELETE FROM jobs WHERE is_sample = TRUE AND posted_by = $1`, [userId]);
  await query(`DELETE FROM events WHERE is_sample = TRUE AND organizer_id = $1`, [userId]);
  await query(`DELETE FROM civic_reports WHERE is_sample = TRUE AND user_id = $1`, [userId]);
  await query(`DELETE FROM local_alerts WHERE is_sample = TRUE AND author_id = $1`, [userId]);
  await query(`DELETE FROM classifieds WHERE is_sample = TRUE AND posted_by = $1`, [userId]);
  await query(`DELETE FROM circles WHERE is_sample = TRUE AND sample_owner_id = $1`, [
    userId,
  ]);

  if (!opts?.keepFlag) {
    await query(
      `UPDATE users
       SET sample_data_active = FALSE,
           sample_data_cleared = TRUE
       WHERE id = $1`,
      [userId],
    );
  }

  if (district) await invalidateFeedCache(district);
  return { cleared: true };
}
