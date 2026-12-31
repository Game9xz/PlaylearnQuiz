import { pool } from "../config/database";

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
         sq.image_url,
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
         AND sq.closed_at IS NULL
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
