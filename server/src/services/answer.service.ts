import { pool } from "../config/database";

interface SubmitAnswerInput {
  sessionQuestionId: number;
  sessionPlayerId: number;
  selectedOptionKey: string;
}

export async function submitAnswer(data: SubmitAnswerInput) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // 1. ตรวจสอบคำถามและ Game Session

    const questionResult = await client.query(
      `SELECT
     sq.session_question_id,
     sq.session_id,
     sq.correct_option_key,
     sq.points,
     sq.started_at,
     sq.time_limit,
     gs.status,
     (
       sq.started_at IS NOT NULL
       AND NOW() <= sq.started_at
         + (sq.time_limit * INTERVAL '1 second')
     ) AS is_within_time
   FROM session_questions sq
   JOIN game_sessions gs
     ON gs.session_id = sq.session_id
   WHERE sq.session_question_id = $1
   FOR UPDATE OF sq
   FOR SHARE OF gs`,
      [data.sessionQuestionId],
    );

    if (questionResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return { status: "QUESTION_NOT_FOUND" };
    }

    const question = questionResult.rows[0];

    if (question.status !== "in_progress") {
      await client.query("ROLLBACK");
      return { status: "GAME_NOT_ACTIVE" };
    }

    if (!question.started_at) {
      await client.query("ROLLBACK");
      return { status: "QUESTION_NOT_STARTED" };
    }

    if (!question.is_within_time) {
      await client.query("ROLLBACK");
      return { status: "TIME_EXPIRED" };
    }

    // 2. ตรวจสอบผู้เล่นว่าอยู่ใน Session นี้จริงหรือไม่
    const playerResult = await client.query(
      `SELECT session_player_id
       FROM session_players
       WHERE session_player_id = $1
         AND session_id = $2
       FOR UPDATE`,
      [data.sessionPlayerId, question.session_id],
    );

    if (playerResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return { status: "PLAYER_NOT_IN_SESSION" };
    }

    // 3. ตรวจสอบว่าตอบคำถามนี้ไปแล้วหรือยัง
    const existingAnswer = await client.query(
      `SELECT answer_id
       FROM answers
       WHERE session_question_id = $1
         AND session_player_id = $2`,
      [data.sessionQuestionId, data.sessionPlayerId],
    );

    if (existingAnswer.rows.length > 0) {
      await client.query("ROLLBACK");
      return { status: "ALREADY_ANSWERED" };
    }

    // 4. ตรวจสอบว่า Option ที่ส่งมามีอยู่จริง
    const options = await client.query(
      `SELECT options_snapshot
       FROM session_questions
       WHERE session_question_id = $1`,
      [data.sessionQuestionId],
    );

    const validOptions = options.rows[0].options_snapshot as {
      option_key: string;
      option_text: string;
    }[];

    const isValidOption = validOptions.some(
      (option) => option.option_key === data.selectedOptionKey,
    );

    if (!isValidOption) {
      await client.query("ROLLBACK");
      return { status: "INVALID_OPTION" };
    }

    // 5. ตรวจคำตอบและคำนวณคะแนน
    const isCorrect = data.selectedOptionKey === question.correct_option_key;

    const scoreEarned = isCorrect ? question.points : 0;

    // 6. บันทึกคำตอบ
    await client.query(
      `INSERT INTO answers (
         session_question_id,
         session_player_id,
         selected_option_key,
         is_correct,
         score_earned
       )
       VALUES ($1, $2, $3, $4, $5)`,
      [
        data.sessionQuestionId,
        data.sessionPlayerId,
        data.selectedOptionKey,
        isCorrect,
        scoreEarned,
      ],
    );

    // 7. อัปเดตคะแนนรวม
    await client.query(
      `UPDATE session_players
       SET total_score = total_score + $1
       WHERE session_player_id = $2`,
      [scoreEarned, data.sessionPlayerId],
    );

    await client.query("COMMIT");

    return {
      status: "ANSWER_SUBMITTED",
      isCorrect,
      scoreEarned,
    };
  } catch (error) {
    await client.query("ROLLBACK");

    const dbError = error as {
      code?: string;
      constraint?: string;
    };

    // ป้องกันการตอบคำถามซ้ำจาก Database Constraint
    if (
      dbError.code === "23505" &&
      dbError.constraint === "unique_answer_per_player_question"
    ) {
      return { status: "ALREADY_ANSWERED" };
    }

    throw error;
  } finally {
    client.release();
  }
}
