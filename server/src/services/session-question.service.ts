import { pool } from "../config/database";

// สรุปผลเมื่อหมดเวลา: เฉลย + อันดับ (คืน null ถ้าเกมจบไปแล้ว)
export async function getQuestionResult(sessionQuestionId: number) {
  const questionResult = await pool.query(
    `SELECT sq.session_id, sq.correct_option_key
     FROM session_questions sq
     JOIN game_sessions gs
       ON gs.session_id = sq.session_id
     WHERE sq.session_question_id = $1
       AND gs.status = 'in_progress'`,
    [sessionQuestionId],
  );

  if (questionResult.rows.length === 0) {
    return null;
  }

  const { session_id, correct_option_key } = questionResult.rows[0];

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
    leaderboard: leaderboardResult.rows,
  };
}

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

// ผู้เล่นต่อ Socket ระหว่างเกม: เพิ่มเข้า Session ถ้ายังไม่อยู่ และคืนคำถามที่ยังเปิดอยู่ (ถ้ามี)
export async function resumePlayerInGame(roomId: string, roomPlayerId: string) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Lock แบบ SHARE: ถ้าครูกำลังเริ่มเกมหรือเปิดคำถามอยู่ จะรอให้เสร็จก่อน
    await client.query(
      `SELECT room_id
       FROM rooms
       WHERE room_id = $1
       FOR SHARE`,
      [roomId],
    );

    const sessionResult = await client.query(
      `SELECT session_id
       FROM game_sessions
       WHERE room_id = $1
         AND status = 'in_progress'
       ORDER BY session_number DESC
       LIMIT 1`,
      [roomId],
    );

    if (sessionResult.rows.length === 0) {
      await client.query("COMMIT");
      return null;
    }

    const sessionId = sessionResult.rows[0].session_id;

    // คนที่หลุดตอนเริ่มเกมจะถูกเพิ่มตรงนี้ (คนที่อยู่แล้วคะแนนไม่เปลี่ยน)
    await client.query(
      `INSERT INTO session_players
       (session_id, room_player_id, total_score, joined_at)
       VALUES ($1, $2, 0, NOW())
       ON CONFLICT (session_id, room_player_id) DO NOTHING`,
      [sessionId, roomPlayerId],
    );

    // ไม่ส่งเฉลย
    const questionResult = await client.query(
      `SELECT
         sq.session_question_id,
         sq.session_id,
         sq.question_order,
         sq.question_text,
         sq.options_snapshot AS options,
         sq.points,
         sq.time_limit,
         sq.started_at,
         CEIL(EXTRACT(EPOCH FROM (
           sq.started_at + (sq.time_limit * INTERVAL '1 second') - clock_timestamp()
         )) * 1000)::int AS remaining_ms,
         EXISTS (
           SELECT 1
           FROM answers a
           JOIN session_players sp
             ON sp.session_player_id = a.session_player_id
           WHERE a.session_question_id = sq.session_question_id
             AND sp.room_player_id = $2
         ) AS already_answered
       FROM session_questions sq
       WHERE sq.session_id = $1
         AND sq.started_at IS NOT NULL
         AND clock_timestamp() < sq.started_at + (sq.time_limit * INTERVAL '1 second')
       ORDER BY sq.question_order DESC
       LIMIT 1`,
      [sessionId, roomPlayerId],
    );

    await client.query("COMMIT");

    return { openQuestion: questionResult.rows[0] ?? null };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
