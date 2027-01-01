import { pool } from "../config/database";
import { removeImagesIfUnused } from "../images/image.storage";

// ตั้งหรือล้างรูปหน้าปกของชุด (เฉพาะเจ้าของ) คืน false ถ้าไม่พบชุด
export async function setSetCover(
  setId: string,
  userId: string,
  coverUrl: string | null,
) {
  // อ่านรูปเก่าใน statement เดียวกับที่แก้ เปลี่ยนพร้อมกันสองคำขอก็ไม่มีไฟล์ค้าง
  const result = await pool.query(
    `UPDATE question_sets s
     SET cover_url = $1, updated_at = NOW()
     FROM (SELECT set_id, cover_url FROM question_sets
           WHERE set_id = $2 AND user_id = $3
           FOR UPDATE) old
     WHERE s.set_id = old.set_id
     RETURNING old.cover_url AS previous`,
    [coverUrl, setId, userId],
  );

  if (!result.rows.length) return false;

  await removeImagesIfUnused([result.rows[0].previous]);
  return true;
}

// ตั้งหรือล้างรูปของคำถาม (เฉพาะเจ้าของชุด) คืน false ถ้าไม่พบคำถาม
export async function setQuestionImage(
  setId: string,
  questionId: string,
  userId: string,
  imageUrl: string | null,
) {
  const client = await pool.connect();
  let previous: string | null = null;

  try {
    await client.query("BEGIN");

    // Lock ชุดคำถาม เหมือนตอนแก้ ลบ และคัดลอก
    const set = await client.query(
      `SELECT set_id FROM question_sets
       WHERE set_id = $1 AND user_id = $2
       FOR UPDATE`,
      [setId, userId],
    );

    const question = set.rows.length
      ? await client.query(
          `SELECT image_url FROM questions
           WHERE question_id = $1 AND set_id = $2`,
          [questionId, setId],
        )
      : null;

    if (!question?.rows.length) {
      await client.query("ROLLBACK");
      return false;
    }

    previous = question.rows[0].image_url;
    await client.query(
      `UPDATE questions SET image_url = $1 WHERE question_id = $2`,
      [imageUrl, questionId],
    );

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  await removeImagesIfUnused([previous]);
  return true;
}
