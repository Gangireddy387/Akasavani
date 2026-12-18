import "dotenv/config";
import { pool, query } from "../shared/database/postgres.js";

/**
 * Clears app content. Does not insert demo users — create accounts via register/admin.
 */
async function seed() {
  await query(`DELETE FROM email_otps`).catch(() => undefined);
  await query(`DELETE FROM post_reports`);
  await query(`DELETE FROM post_comments`);
  await query(`DELETE FROM post_likes`);
  await query(`DELETE FROM posts`);
  await query(`DELETE FROM user_circles`);
  await query(`DELETE FROM civic_reports`);
  await query(`DELETE FROM events`);
  await query(`DELETE FROM jobs`);
  await query(`DELETE FROM circles`);
  await query(`DELETE FROM users`);

  console.log("Cleared all users and content. No sample accounts were created.");
  console.log("Register at /register or create users from an admin account.");
  await pool.end();
}

seed().catch(async (err) => {
  console.error(err);
  await pool.end();
  process.exit(1);
});
