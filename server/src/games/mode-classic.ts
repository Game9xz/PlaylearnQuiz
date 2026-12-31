import { pool } from "../config/database";

// โหมด classic: ครูเปิดคำถามทีละข้อตามลำดับ ผู้เล่นตอบภายในเวลาที่กำหนด
// แล้วสรุปเฉลยและอันดับเมื่อหมดเวลา

// ---------- การคิดคะแนน ----------
// ตอบถูกได้ 1000 + โบนัสความเร็วตามสัดส่วนเวลาที่เหลือ ตอบผิดได้ 0
// ระบบกำหนดคะแนนเอง ครูกำหนดรายข้อไม่ได้
export const BASE_POINTS = 1000; // ใส่ลง session_questions ตอนเริ่มเกม
// โบนัสสูงสุดเป็นสัดส่วนของคะแนนข้อ (0.5 = 50%)
const MAX_SPEED_BONUS_RATE = 0.5;

function calculateScore(
  isCorrect: boolean,
  points: number,
  remainingRatio: number, // 1 = ตอบทันที, 0 = ตอบตอนหมดเวลา
) {
  if (!isCorrect) return 0;

  const ratio = Math.min(Math.max(remainingRatio, 0), 1);

  return points + Math.round(points * MAX_SPEED_BONUS_RATE * ratio);
}

// ---------- เปิดคำถาม ----------
export async function startSessionQuestion(sessionQuestionId: number) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // 1. Lock ห้อง เพื่อไม่ให้สองคำขอเปิดคำถามพร้อมกันผ่านการตรวจได้ทั้งคู่
    // (ไม่ Lock game_sessions เพื่อเลี่ยง Deadlock กับ submitAnswer)
    const targetResult = await client.query(
      `SELECT sq.session_id, sq.question_order, sq.started_at
       FROM session_questions sq
       JOIN game_sessions gs
         ON gs.session_id = sq.session_id
       JOIN rooms r
         ON r.room_id = gs.room_id
       WHERE sq.session_question_id = $1
         AND gs.status = 'in_progress'
       FOR UPDATE OF r`,
      [sessionQuestionId],
    );

    const target = targetResult.rows[0];

    if (!target || target.started_at) {
      await client.query("ROLLBACK");
      return { status: "QUESTION_NOT_AVAILABLE" };
    }

    // 2. ต้องไม่มีข้อที่ยังไม่หมดเวลา และต้องไม่ข้ามลำดับ
    const stateResult = await client.query(
      `SELECT
         COALESCE(BOOL_OR(
           started_at IS NOT NULL
           AND closed_at IS NULL
           AND NOW() <= started_at + (time_limit * INTERVAL '1 second')
         ), FALSE) AS has_open_question,
         COALESCE(BOOL_OR(
           started_at IS NULL AND question_order < $2
         ), FALSE) AS has_skipped_question
       FROM session_questions
       WHERE session_id = $1`,
      [target.session_id, target.question_order],
    );

    const state = stateResult.rows[0];

    if (state.has_open_question) {
      await client.query("ROLLBACK");
      return { status: "PREVIOUS_QUESTION_STILL_OPEN" };
    }

    if (state.has_skipped_question) {
      await client.query("ROLLBACK");
      return { status: "QUESTION_OUT_OF_ORDER" };
    }

    // 3. เปิดคำถาม
    const result = await client.query(
      `UPDATE session_questions sq
       SET started_at = NOW()
       FROM game_sessions gs
       WHERE sq.session_question_id = $1
         AND sq.session_id = gs.session_id
         AND gs.status = 'in_progress'
         AND sq.started_at IS NULL
       RETURNING
         sq.session_question_id,
         sq.session_id,
         sq.question_order,
         sq.question_text,
         sq.image_url,
         sq.options_snapshot AS options,
         sq.points,
         sq.time_limit,
         sq.started_at`,
      [sessionQuestionId],
    );

    if (result.rows.length === 0) {
      await client.query("ROLLBACK");
      return { status: "QUESTION_NOT_AVAILABLE" };
    }

    await client.query("COMMIT");

    return {
      status: "SUCCESS",
      question: result.rows[0],
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// ---------- รับคำตอบ ----------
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
       AND sq.closed_at IS NULL
       AND NOW() <= sq.started_at
         + (sq.time_limit * INTERVAL '1 second')
     ) AS is_within_time,
     (EXTRACT(EPOCH FROM (
       sq.started_at + (sq.time_limit * INTERVAL '1 second') - NOW()
     )) / sq.time_limit)::float8 AS remaining_ratio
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

    const scoreEarned = calculateScore(
      isCorrect,
      question.points,
      question.remaining_ratio,
    );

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

// ---------- ปิดข้อ ----------
// คืน true เฉพาะคำขอที่ปิดได้จริง จึงแจ้งผลข้อครั้งเดียว
// onlyIfAllAnswered: ปิดก่อนหมดเวลาเมื่อผู้เล่นในเกมตอบครบทุกคน รวมคนที่หลุดชั่วคราว
// (หลุดแล้วไม่กลับมา ข้อจะปิดตอนหมดเวลาแทน)
export async function closeQuestion(
  sessionQuestionId: number,
  onlyIfAllAnswered: boolean,
) {
  const result = await pool.query(
    `UPDATE session_questions sq
     SET closed_at = NOW()
     WHERE sq.session_question_id = $1
       AND sq.started_at IS NOT NULL
       AND sq.closed_at IS NULL
       AND (
         NOT $2::boolean
         OR NOT EXISTS (
           SELECT 1
           FROM session_players sp
           WHERE sp.session_id = sq.session_id
             AND NOT EXISTS (
               SELECT 1
               FROM answers a
               WHERE a.session_question_id = sq.session_question_id
                 AND a.session_player_id = sp.session_player_id
             )
         )
       )`,
    [sessionQuestionId, onlyIfAllAnswered],
  );

  return result.rowCount === 1;
}

// ---------- สรุปผลข้อ ----------
// สรุปผลเมื่อปิดข้อ: เฉลย + อันดับ (คืน null ถ้าเกมจบไปแล้ว)
export async function getQuestionResult(sessionQuestionId: number) {
  const questionResult = await pool.query(
    `SELECT sq.session_id, sq.correct_option_key, r.show_answer
     FROM session_questions sq
     JOIN game_sessions gs
       ON gs.session_id = sq.session_id
     JOIN rooms r
       ON r.room_id = gs.room_id
     WHERE sq.session_question_id = $1
       AND gs.status = 'in_progress'`,
    [sessionQuestionId],
  );

  if (questionResult.rows.length === 0) {
    return null;
  }

  const { session_id, correct_option_key, show_answer } = questionResult.rows[0];

  const leaderboardResult = await pool.query(
    `SELECT
       sp.session_player_id,
       rp.room_player_id,
       rp.player_name,
       sp.total_score,
       (RANK() OVER (ORDER BY sp.total_score DESC))::int AS rank
     FROM session_players sp
     JOIN room_players rp
       ON rp.room_player_id = sp.room_player_id
     WHERE sp.session_id = $1
     ORDER BY rank ASC, sp.session_player_id ASC`,
    [session_id],
  );

  return {
    session_question_id: sessionQuestionId,
    correct_option_key,
    show_answer: show_answer as boolean,
    leaderboard: leaderboardResult.rows,
  };
}
