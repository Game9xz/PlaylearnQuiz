import { pool } from "../config/database";

export interface CreateQuestionInput {
  questionText: string;
  timeLimit: number;
  options: { optionKey: string; optionText: string; isCorrect: boolean }[];
}

// เพิ่มคำถามต่อท้ายชุด ทั้งหมดใน Transaction เดียว คืน false ถ้าไม่ใช่ชุดของครูคนนี้
export async function importQuestions(
  setId: string,
  userId: string,
  questions: CreateQuestionInput[],
) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const set = await client.query(
      `SELECT set_id FROM question_sets
       WHERE set_id = $1 AND user_id = $2
       FOR UPDATE`,
      [setId, userId],
    );

    if (set.rows.length === 0) {
      await client.query("ROLLBACK");
      return false;
    }

    // ใส่ทีละข้อตามลำดับในไฟล์ ลำดับข้อในเกมอิงจาก question_id
    for (const question of questions) {
      const inserted = await client.query(
        `INSERT INTO questions (set_id, question_text, time_limit)
         VALUES ($1, $2, $3)
         RETURNING question_id`,
        [setId, question.questionText, question.timeLimit],
      );

      await client.query(
        `INSERT INTO question_options (question_id, option_key, option_text, is_correct)
         SELECT $1, * FROM unnest($2::text[], $3::text[], $4::boolean[])`,
        [
          inserted.rows[0].question_id,
          question.options.map((o) => o.optionKey),
          question.options.map((o) => o.optionText),
          question.options.map((o) => o.isCorrect),
        ],
      );
    }

    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
