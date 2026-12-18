import "dotenv/config";
import bcrypt from "bcryptjs";
import { pool, query } from "../shared/database/postgres.js";

async function seed() {
  const passwordHash = await bcrypt.hash("password123", 10);

  // Clear all content; keep only login accounts below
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

  await query(
    `INSERT INTO users
      (id, name, phone, password_hash, avatar, bio, state, district, mandal, village, language, verified, role)
     VALUES
      ('u_super','Akasa Super Admin','9000000000',$1,'https://i.pravatar.cc/150?u=super','Platform super admin','Andhra Pradesh','Guntur','Tenali','Angalakuduru','en',true,'super_admin'),
      ('u_demo','Ravi Kumar','9876543210',$1,'https://i.pravatar.cc/150?u=ravi','Local voice · civic watcher','Andhra Pradesh','Guntur','Tenali','Angalakuduru','en',true,'citizen'),
      ('u_reporter','Sita Devi','9876543211',$1,'https://i.pravatar.cc/150?u=sita','District correspondent','Andhra Pradesh','Guntur','Tenali','Angalakuduru','te',true,'reporter')`,
    [passwordHash],
  );

  console.log("Seeded login accounts only (no sample posts/jobs/events/civic/circles).");
  console.log("Demo login: phone 9876543210 / password password123");
  console.log("Super admin: phone 9000000000 / password password123");
  console.log("Reporter: phone 9876543211 / password password123");
  await pool.end();
}

seed().catch(async (err) => {
  console.error(err);
  await pool.end();
  process.exit(1);
});
