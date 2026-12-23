import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { nanoid } from "nanoid";
import { query } from "../../shared/database/postgres.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** ID photos live outside data/uploads, so the public /uploads route can never serve them. */
export const pressIdDir = path.resolve(__dirname, "../../../data/private/press-ids");

export type PressProfile = {
  organisation: string;
  designation: string;
  pressId: string;
  coverageArea: string;
  experienceYears: number | null;
  hasIdPhoto: boolean;
};

export type PressFields = Omit<PressProfile, "hasIdPhoto">;

export function mapPress(row: Record<string, unknown> | null | undefined): PressProfile | null {
  if (!row) return null;
  return {
    organisation: String(row.organisation ?? ""),
    designation: String(row.designation ?? ""),
    pressId: String(row.press_id ?? ""),
    coverageArea: String(row.coverage_area ?? ""),
    experienceYears: row.experience_years == null ? null : Number(row.experience_years),
    hasIdPhoto: Boolean(row.id_photo),
  };
}

export async function getPress(userId: string) {
  const res = await query(`SELECT * FROM press_profiles WHERE user_id = $1`, [userId]);
  return mapPress(res.rows[0]);
}

export async function getIdPhotoFile(userId: string): Promise<string | null> {
  const res = await query(`SELECT id_photo FROM press_profiles WHERE user_id = $1`, [userId]);
  return res.rows[0]?.id_photo ? String(res.rows[0].id_photo) : null;
}

export async function savePress(userId: string, data: PressFields) {
  const res = await query(
    `INSERT INTO press_profiles
       (user_id, organisation, designation, press_id, coverage_area, experience_years)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (user_id) DO UPDATE
       SET organisation = EXCLUDED.organisation,
           designation = EXCLUDED.designation,
           press_id = EXCLUDED.press_id,
           coverage_area = EXCLUDED.coverage_area,
           experience_years = EXCLUDED.experience_years,
           updated_at = NOW()
     RETURNING *`,
    [
      userId,
      data.organisation,
      data.designation,
      data.pressId,
      data.coverageArea,
      data.experienceYears,
    ],
  );
  return mapPress(res.rows[0]);
}

async function removeFile(file: string | null) {
  if (!file) return;
  await fs.rm(path.join(pressIdDir, path.basename(file)), { force: true });
}

export async function saveIdPhoto(userId: string, buffer: Buffer, ext: string) {
  await fs.mkdir(pressIdDir, { recursive: true });
  const file = `${nanoid(24)}${ext}`;
  await fs.writeFile(path.join(pressIdDir, file), buffer);
  const previous = await getIdPhotoFile(userId);
  try {
    const res = await query(
      `INSERT INTO press_profiles (user_id, id_photo) VALUES ($1,$2)
       ON CONFLICT (user_id) DO UPDATE SET id_photo = EXCLUDED.id_photo, updated_at = NOW()
       RETURNING *`,
      [userId, file],
    );
    await removeFile(previous);
    return mapPress(res.rows[0]);
  } catch (err) {
    await removeFile(file);
    throw err;
  }
}

export async function deleteIdPhoto(userId: string) {
  const previous = await getIdPhotoFile(userId);
  await query(
    `UPDATE press_profiles SET id_photo = NULL, updated_at = NOW() WHERE user_id = $1`,
    [userId],
  );
  await removeFile(previous);
  return getPress(userId);
}
