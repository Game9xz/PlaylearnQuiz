import { pool } from "../config/database";
import { removeImagesIfUnused } from "../images/image.storage";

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
