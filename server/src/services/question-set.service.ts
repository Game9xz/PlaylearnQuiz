import { pool } from "../config/database";
import { removeImagesIfUnused } from "../images/image.storage";

interface CreateQuestionSetInput {
  userId: string;
  title: string;
  description?: string;
  isPublic?: boolean;
}

export async function createQuestionSet(data: CreateQuestionSetInput) {
  const result = await pool.query(
    `INSERT INTO question_sets (
            user_id,
            title,
            description,
            is_public
        )
        VALUES ($1, $2, $3, $4)
        RETURNING
            set_id,
            user_id,
            title,
            description,
            is_public,
            created_at,
            updated_at`,
    [data.userId, data.title, data.description ?? null, data.isPublic ?? false],
  );

  return result.rows[0];
}

export async function getAllQuestionSets(userId: string) {
  const result = await pool.query(
    `SELECT
            set_id,
            user_id,
            title,
            description,
            is_public,
            is_blocked,
            cover_url,
            created_at,
            updated_at
         FROM question_sets
         WHERE user_id = $1
         ORDER BY created_at DESC`,
    [userId],
  );

  return result.rows;
}

export async function getQuestionSetById(setId: string, userId: string) {
  const result = await pool.query(
    `SELECT
            set_id,
            user_id,
            title,
            description,
            is_public,
            is_blocked,
            cover_url,
            created_at,
            updated_at
         FROM question_sets
         WHERE set_id = $1
         AND (user_id = $2 OR is_public = TRUE)`,
    [setId, userId],
  );

  return result.rows[0] || null;
}

export async function updateQuestionSet(
  setId: string,
  userId: string,
  title: string,
  description: string,
  isPublic: boolean,
) {
  const result = await pool.query(
    `UPDATE question_sets
         SET
            title = $1,
            description = $2,
            is_public = $3,
            updated_at = NOW()
         WHERE set_id = $4
         AND user_id = $5
         AND NOT (is_blocked AND $3)
         RETURNING
            set_id,
            user_id,
            title,
            description,
            is_public,
            created_at,
            updated_at`,
    [title, description, isPublic, setId, userId],
  );

  if (result.rows[0]) {
    return result.rows[0];
  }

  // ไม่ถูกแก้เพราะถูก admin ถอดไว้ หรือเพราะไม่พบชุดคำถาม
  const blocked = await pool.query(
    `SELECT 1
     FROM question_sets
     WHERE set_id = $1 AND user_id = $2 AND is_blocked`,
    [setId, userId],
  );

  return blocked.rows.length && isPublic ? ("BLOCKED" as const) : null;
}

export async function deleteQuestionSet(setId: string, userId: string) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // 1. Check ownership and lock the question set
    const questionSet = await client.query(
      `SELECT set_id, cover_url
             FROM question_sets
             WHERE set_id = $1
             AND user_id = $2
             FOR UPDATE`,
      [setId, userId],
    );

    if (questionSet.rows.length === 0) {
      await client.query("ROLLBACK");
      return { status: "NOT_FOUND" };
    }

    // 2. Check whether this question set is used by rooms
    const rooms = await client.query(
      `SELECT room_id
             FROM rooms
             WHERE set_id = $1
             LIMIT 1`,
      [setId],
    );

    if (rooms.rows.length > 0) {
      await client.query("ROLLBACK");
      return { status: "IN_USE" };
    }

    // 3. Delete question options
    await client.query(
      `DELETE FROM question_options
             WHERE question_id IN (
                SELECT question_id
                FROM questions
                WHERE set_id = $1
             )`,
      [setId],
    );

    // 4. Delete questions
    const deleted = await client.query(
      `DELETE FROM questions
             WHERE set_id = $1
             RETURNING image_url`,
      [setId],
    );

    // 5. Delete question set
    await client.query(
      `DELETE FROM question_sets
             WHERE set_id = $1
             AND user_id = $2`,
      [setId, userId],
    );

    await client.query("COMMIT");
    await removeImagesIfUnused([
      questionSet.rows[0].cover_url,
      ...deleted.rows.map((row) => row.image_url),
    ]);

    return { status: "DELETED" };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

const PUBLIC_PAGE_SIZE = 20;

// ชุดที่คนอื่นเห็นได้: เปิดสาธารณะ ไม่ถูกถอด เจ้าของไม่ถูกระงับ และมีคำถามแล้ว
export async function searchPublicQuestionSets(
  userId: string,
  search: string,
  page: number,
) {
  // ให้ % และ _ ที่ผู้ใช้พิมพ์เป็นตัวอักษรธรรมดา
  const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;

  const result = await pool.query(
    `SELECT
       s.set_id,
       s.title,
       s.description,
       u.username AS owner_name,
       (s.user_id = $1) AS is_mine,
       (SELECT COUNT(*)::int FROM questions q WHERE q.set_id = s.set_id) AS question_count,
       s.created_at,
       (COUNT(*) OVER ())::int AS total
     FROM question_sets s
     JOIN users u ON u.user_id = s.user_id
     WHERE s.is_public
       AND NOT s.is_blocked
       AND u.is_active
       AND EXISTS (SELECT 1 FROM questions q WHERE q.set_id = s.set_id)
       AND (s.title ILIKE $2 OR s.description ILIKE $2)
     ORDER BY s.created_at DESC, s.set_id DESC
     LIMIT $3 OFFSET $4`,
    [userId, pattern, PUBLIC_PAGE_SIZE, (page - 1) * PUBLIC_PAGE_SIZE],
  );

  return {
    total: result.rows[0]?.total ?? 0,
    page_size: PUBLIC_PAGE_SIZE,
    questionSets: result.rows.map(({ total, ...set }) => set),
  };
}

// คัดลอกชุดสาธารณะ (หรือชุดของตัวเอง) เป็นชุดส่วนตัวใหม่
// ชุดที่ถูกถอดคัดลอกไม่ได้แม้เป็นเจ้าของ ไม่งั้นสำเนาจะเปิดสาธารณะได้อีก
export async function copyQuestionSet(setId: string, userId: string) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Lock ต้นฉบับ กันถูกลบหรือแก้ระหว่างคัดลอก
    const source = await client.query(
      `SELECT s.title, s.description, s.cover_url
       FROM question_sets s
       JOIN users u ON u.user_id = s.user_id
       WHERE s.set_id = $1
         AND NOT s.is_blocked
         AND (s.user_id = $2 OR (s.is_public AND u.is_active))
       FOR UPDATE OF s`,
      [setId, userId],
    );

    if (source.rows.length === 0) {
      await client.query("ROLLBACK");
      return null;
    }

    const created = await client.query(
      `INSERT INTO question_sets (user_id, title, description, is_public, cover_url)
       VALUES ($1, $2, $3, FALSE, $4)
       RETURNING set_id, user_id, title, description, is_public, cover_url, created_at, updated_at`,
      [userId, source.rows[0].title, source.rows[0].description, source.rows[0].cover_url],
    );
    const copy = created.rows[0];

    // ใส่ทีละข้อตามลำดับเดิม ลำดับข้อในเกมอิงจาก question_id
    const questions = await client.query(
      `SELECT question_id FROM questions WHERE set_id = $1 ORDER BY question_id`,
      [setId],
    );

    for (const { question_id } of questions.rows) {
      const question = await client.query(
        `INSERT INTO questions (set_id, question_text, image_url, time_limit, points)
         SELECT $1, question_text, image_url, time_limit, points
         FROM questions
         WHERE question_id = $2
         RETURNING question_id`,
        [copy.set_id, question_id],
      );
      await client.query(
        `INSERT INTO question_options (question_id, option_key, option_text, is_correct)
         SELECT $1, option_key, option_text, is_correct
         FROM question_options
         WHERE question_id = $2`,
        [question.rows[0].question_id, question_id],
      );
    }

    await client.query("COMMIT");

    return { ...copy, question_count: questions.rows.length };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// ---------- รายการโปรด (ตาราง favorite_sets) ----------
// เงื่อนไขชุดที่ครูคนนี้ยังมองเห็น ($1 = user_id): ของตัวเอง หรือสาธารณะที่ไม่ถูกถอดและเจ้าของไม่ถูกระงับ
const VISIBLE_SET = `(s.user_id = $1 OR (s.is_public AND NOT s.is_blocked AND u.is_active))`;

export async function addFavoriteSet(userId: string, setId: string) {
  // กดซ้ำไม่ error
  const result = await pool.query(
    `WITH visible AS (
       SELECT s.set_id
       FROM question_sets s
       JOIN users u ON u.user_id = s.user_id
       WHERE s.set_id = $2 AND ${VISIBLE_SET}
     ), added AS (
       INSERT INTO favorite_sets (user_id, set_id)
       SELECT $1, set_id FROM visible
       ON CONFLICT DO NOTHING
     )
     SELECT set_id FROM visible`,
    [userId, setId],
  );

  return result.rows.length > 0;
}

export async function removeFavoriteSet(userId: string, setId: string) {
  await pool.query(
    `DELETE FROM favorite_sets WHERE user_id = $1 AND set_id = $2`,
    [userId, setId],
  );
}

// ชุดที่ถูกปิดสาธารณะหรือถูกถอดจะซ่อนไว้ ถ้าเปิดใหม่จะกลับมาเอง
export async function getFavoriteSets(userId: string) {
  const result = await pool.query(
    `SELECT
       s.set_id,
       s.title,
       s.description,
       s.cover_url,
       u.username AS owner_name,
       (s.user_id = $1) AS is_mine,
       (SELECT COUNT(*)::int FROM questions q WHERE q.set_id = s.set_id) AS question_count,
       f.created_at AS favorited_at
     FROM favorite_sets f
     JOIN question_sets s ON s.set_id = f.set_id
     JOIN users u ON u.user_id = s.user_id
     WHERE f.user_id = $1 AND ${VISIBLE_SET}
     ORDER BY f.created_at DESC, s.set_id DESC`,
    [userId],
  );

  return result.rows;
}
