import { query } from "../database/postgres.js";
import { logger } from "../logging/logger.js";

export type AnalyticsProps = Record<string, string | number | boolean | null>;

export type AnalyticsEventRow = {
  name: string;
  userId?: string | null;
  anonId?: string | null;
  sessionId?: string | null;
  platform?: string;
  path?: string | null;
  district?: string | null;
  props?: AnalyticsProps;
  at?: Date;
};

export async function insertAnalyticsEvents(rows: AnalyticsEventRow[]) {
  if (!rows.length) return;
  const params: unknown[] = [];
  const values = rows.map((row) => {
    params.push(
      row.name,
      row.userId || null,
      row.anonId || null,
      row.sessionId || null,
      row.platform || "web",
      row.path || null,
      row.district || null,
      JSON.stringify(row.props || {}),
      row.at || new Date(),
    );
    const n = params.length;
    return `($${n - 8},$${n - 7},$${n - 6},$${n - 5},$${n - 4},$${n - 3},$${n - 2},$${n - 1}::jsonb,$${n})`;
  });
  await query(
    `INSERT INTO analytics_events
       (name, user_id, anon_id, session_id, platform, path, district, props, created_at)
     VALUES ${values.join(",")}`,
    params,
  );
}

/** Fire-and-forget server event (signup, approval, post). Never fails the request. */
export function trackServerEvent(
  name: string,
  fields: Omit<AnalyticsEventRow, "name" | "platform"> = {},
) {
  void insertAnalyticsEvents([{ ...fields, name, platform: "server" }]).catch((err) => {
    logger.warn({ err, name }, "analytics event not stored");
  });
}
