import fs from "fs";
import pg from "pg";
import bcrypt from "bcryptjs";
import { nanoid } from "nanoid";

const env = fs.readFileSync(new URL("../.env", import.meta.url), "utf8");
const password = env.match(/^DB_PASSWORD=(.*)$/m)?.[1]?.trim();
const pool = new pg.Pool({
  database: "akasavani",
  user: "postgres",
  password,
  host: "localhost",
  port: 5432,
});

const email = "mobile.review@example.com";
await pool.query("DELETE FROM users WHERE email = $1", [email]);
const hash = await bcrypt.hash("TestPhoto123!", 10);
await pool.query(
  `INSERT INTO users
    (id, name, email, password_hash, state, district, mandal, village, language, verified, role, onboarding_done)
   VALUES ($1,$2,$3,$4,'Telangana','Hyderabad','Serilingampally','Gachibowli','en',true,'citizen',true)`,
  [nanoid(), "Mobile Review", email, hash],
);
console.log("created");
await pool.end();
