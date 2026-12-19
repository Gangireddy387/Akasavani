import { nanoid } from "nanoid";
import { env } from "../../config/env.js";
import { query, withTransaction } from "../database/postgres.js";
import { notifyDistrictUsers } from "../realtime/socket.js";

const DIGEST_LOCK_KEY = 81433201;

export type DigestKind = "job" | "alert";

type DigestEvent = {
  id: string;
  district: string;
  kind: DigestKind;
  title: string;
  href: string | null;
  ref_id: string | null;
};

let timer: ReturnType<typeof setInterval> | null = null;
let flushing = false;

function normDistrict(district: string) {
  return String(district || "").trim();
}

/** Queue a job/alert for the next district digest (does not notify yet). */
export async function enqueueDistrictDigest(input: {
  district: string;
  kind: DigestKind;
  title: string;
  href?: string;
  refId?: string;
}): Promise<void> {
  const district = normDistrict(input.district);
  if (!district || !input.title.trim()) return;

  await query(
    `INSERT INTO district_digest_events (id, district, kind, title, href, ref_id)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [
      nanoid(),
      district,
      input.kind,
      input.title.trim().slice(0, 180),
      input.href || null,
      input.refId || null,
    ],
  );

  const countRes = await query<{ c: number }>(
    `SELECT COUNT(*)::int AS c FROM district_digest_events WHERE LOWER(district) = LOWER($1)`,
    [district],
  );
  if (Number(countRes.rows[0]?.c || 0) >= env.digestFlushAt) {
    void flushDistrictDigests(district).catch((err) => {
      console.warn("[digest] early flush failed:", err);
    });
  }
}

function buildDigestCopy(events: DigestEvent[]) {
  const jobs = events.filter((e) => e.kind === "job");
  const alerts = events.filter((e) => e.kind === "alert");
  const parts: string[] = [];
  if (jobs.length) {
    parts.push(`${jobs.length} new job${jobs.length === 1 ? "" : "s"}`);
  }
  if (alerts.length) {
    parts.push(`${alerts.length} alert${alerts.length === 1 ? "" : "s"}`);
  }
  const title = parts.length
    ? `${parts.join(" · ")} in ${events[0].district}`
    : `Local updates in ${events[0].district}`;

  const samples = events
    .slice(0, 3)
    .map((e) => e.title)
    .join(" · ");
  const extra = events.length > 3 ? ` · +${events.length - 3} more` : "";
  const body = `${samples}${extra}`;

  let href = "/app";
  if (jobs.length && !alerts.length) href = "/app/jobs";
  else if (alerts.length && !jobs.length) href = "/app/alerts";
  else if (jobs.length && alerts.length) href = "/app/jobs";

  return { title, body, href };
}

/** Flush queued events into one notification per district user. */
export async function flushDistrictDigests(onlyDistrict?: string): Promise<number> {
  if (flushing) return 0;
  flushing = true;
  let notified = 0;
  try {
    const claimed = await withTransaction(async (client) => {
      const lock = await client.query<{ ok: boolean }>(
        `SELECT pg_try_advisory_xact_lock($1) AS ok`,
        [DIGEST_LOCK_KEY],
      );
      if (!lock.rows[0]?.ok) return [] as DigestEvent[];

      const params: unknown[] = [];
      let sql = `SELECT id, district, kind, title, href, ref_id
                 FROM district_digest_events`;
      if (onlyDistrict) {
        params.push(onlyDistrict);
        sql += ` WHERE LOWER(district) = LOWER($1)`;
      }
      sql += ` ORDER BY created_at ASC LIMIT 500 FOR UPDATE SKIP LOCKED`;

      const rows = await client.query<DigestEvent>(sql, params);
      if (!rows.rowCount) return [] as DigestEvent[];
      const ids = rows.rows.map((row) => row.id);
      await client.query(`DELETE FROM district_digest_events WHERE id = ANY($1::text[])`, [ids]);
      return rows.rows;
    });

    if (!claimed.length) return 0;

    const byDistrict = new Map<string, DigestEvent[]>();
    for (const row of claimed) {
      const key = row.district.trim().toLowerCase();
      const list = byDistrict.get(key) || [];
      list.push(row);
      byDistrict.set(key, list);
    }

    for (const [, events] of byDistrict) {
      const { title, body, href } = buildDigestCopy(events);
      await notifyDistrictUsers({
        district: events[0].district,
        title,
        body,
        href,
        kind: "digest",
      });
      notified += 1;
    }
    return notified;
  } catch (err) {
    console.warn("[digest] flush failed:", err);
    return notified;
  } finally {
    flushing = false;
  }
}

/** Start periodic digest flushes (idempotent). */
export function startDistrictDigestScheduler() {
  if (timer) return;
  const ms = env.digestIntervalSec * 1000;
  timer = setInterval(() => {
    void flushDistrictDigests().catch(() => undefined);
  }, ms);
  if (typeof timer === "object" && "unref" in timer) {
    timer.unref();
  }
  console.log(
    `District digest: every ${env.digestIntervalSec}s (early flush at ${env.digestFlushAt} events)`,
  );
}
