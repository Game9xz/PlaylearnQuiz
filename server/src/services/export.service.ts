import { pool } from "../config/database";

// ข้อมูลผลเกมสำหรับครู: ประวัติห้อง และรายละเอียดของเกมที่จบแล้ว

export interface ReportPlayer {
  session_player_id: string;
  room_player_id: string;
  player_name: string;
  avatar: string | null;
  total_score: number;
  final_rank: number | null;
  // มีเฉพาะ tower_defense
  base_hp: number | null;
  damage_dealt: number | null;
}

export interface ReportQuestion {
  session_question_id: string;
  question_order: number;
  question_text: string;
  options: { option_key: string; option_text: string }[];
  correct_option_key: string;
}

export interface ReportAnswer {
  session_player_id: string;
  session_question_id: string;
  // null = เกมที่เล่นก่อนเริ่มเก็บตัวเลือก
  selected_option_key: string | null;
  is_correct: boolean;
  // null = โหมดนั้นไม่ได้บันทึกไว้
  elapsed_ms: number | null;
  points: number | null;
}

export interface GameReport {
  room_code: string;
  game_mode: string;
  set_title: string;
  started_at: Date;
  ended_at: Date | null;
  players: ReportPlayer[];
  questions: ReportQuestion[];
  answers: ReportAnswer[];
}

// คำตอบของแต่ละโหมดเก็บไว้คนละที่:
//   classic, racing       -> ตาราง answers
//   gold_quest, coop_boss -> game_events ของแต่ละตา (ตาที่ไม่ได้ตอบไม่มี correct)
//   tower_defense         -> game_events ชนิด td_answer
//
// เวลาตอบ (คำนวณจากเวลาที่บันทึกไว้):
//   classic   = answered_at - เวลาที่ครูเปิดข้อ
//   racing    = answered_at - เวลาที่ส่งข้อให้ผู้เล่น
//   coop_boss = (wait_until - ช่วงรอ) - เวลาที่ส่งข้อ  ช่วงรอ = WRONG_WAIT_MS เมื่อตอบผิด
//   gold_quest, tower_defense ไม่ได้บันทึกไว้
// คะแนนรายคำตอบ: score_earned, ทองจากหีบของตานั้น (amount), ดาเมจ
const ANSWERS_QUERY = `
  SELECT
    a.session_player_id,
    a.session_question_id,
    a.selected_option_key::text AS selected_option_key,
    a.is_correct,
    ROUND(EXTRACT(EPOCH FROM (
      a.answered_at - COALESCE(served.created_at, sq.started_at)
    )) * 1000)::int AS elapsed_ms,
    a.score_earned AS points,
    a.answered_at,
    0::bigint AS event_id
  FROM answers a
  JOIN session_players sp ON sp.session_player_id = a.session_player_id
  JOIN session_questions sq ON sq.session_question_id = a.session_question_id
  LEFT JOIN game_events served
    ON served.session_player_id = a.session_player_id
   AND served.event_type = 'question_served'
   AND (served.event_data->>'session_question_id')::bigint = a.session_question_id
  WHERE sp.session_id = $1

  UNION ALL

  SELECT
    ge.session_player_id,
    (ge.event_data->>'session_question_id')::bigint,
    ge.event_data->>'selected',
    (ge.event_data->>'correct')::boolean,
    CASE WHEN ge.event_type = 'cb_turn' THEN
      ROUND(EXTRACT(EPOCH FROM (
        (ge.event_data->>'wait_until')::timestamptz - ge.created_at
      )) * 1000)::int
      - CASE WHEN (ge.event_data->>'correct')::boolean THEN 0 ELSE 3000 END
    END,
    CASE ge.event_type
      WHEN 'cb_turn' THEN (ge.event_data->>'damage')::int
      WHEN 'gq_turn' THEN COALESCE((ge.event_data->>'amount')::int, 0)
    END,
    ge.created_at,
    ge.event_id
  FROM game_events ge
  WHERE ge.session_id = $1
    AND ge.session_player_id IS NOT NULL
    AND ge.event_type IN ('gq_turn', 'cb_turn', 'td_answer')
    AND ge.event_data->>'correct' IS NOT NULL

  ORDER BY session_player_id, answered_at, event_id`;

export async function getGameReport(roomCode: string, hostId: string) {
  const roomResult = await pool.query(
    `SELECT r.room_id, r.room_code, r.game_mode, r.status, qs.title AS set_title
     FROM rooms r
     JOIN question_sets qs ON qs.set_id = r.set_id
     WHERE r.room_code = $1
       AND r.host_id = $2`,
    [roomCode, hostId],
  );
  const room = roomResult.rows[0];

  if (!room) return { status: "ROOM_NOT_FOUND" as const };
  if (room.status !== "finished") return { status: "NOT_FINISHED" as const };

  const sessionResult = await pool.query(
    `SELECT session_id, started_at, ended_at
     FROM game_sessions
     WHERE room_id = $1
       AND status = 'finished'
     ORDER BY session_number DESC
     LIMIT 1`,
    [room.room_id],
  );
  const session = sessionResult.rows[0];

  // ห้องที่ถูกปิดก่อนเริ่มเกม
  if (!session) return { status: "NO_GAME" as const };

  const [players, questions, answers] = await Promise.all([
    pool.query(
      `SELECT sp.session_player_id, sp.room_player_id, rp.player_name, rp.avatar, sp.total_score, sp.final_rank,
         (ge.event_data->>'hp')::int AS base_hp,
         (ge.event_data->>'dealt')::int AS damage_dealt
       FROM session_players sp
       JOIN room_players rp ON rp.room_player_id = sp.room_player_id
       LEFT JOIN game_events ge
         ON ge.session_player_id = sp.session_player_id
        AND ge.event_type = 'td_state'
       WHERE sp.session_id = $1
       ORDER BY sp.final_rank, rp.player_name`,
      [session.session_id],
    ),
    pool.query(
      `SELECT
         session_question_id,
         question_order,
         question_text,
         options_snapshot AS options,
         correct_option_key
       FROM session_questions
       WHERE session_id = $1
       ORDER BY question_order`,
      [session.session_id],
    ),
    pool.query(ANSWERS_QUERY, [session.session_id]),
  ]);

  const report: GameReport = {
    room_code: room.room_code,
    game_mode: room.game_mode,
    set_title: room.set_title,
    started_at: session.started_at,
    ended_at: session.ended_at,
    players: players.rows,
    questions: questions.rows,
    answers: answers.rows,
  };

  return { status: "SUCCESS" as const, report };
}

// เกมที่เล่นจบแล้วของครูคนนี้ ใหม่สุดก่อน
export async function getGameHistory(hostId: string) {
  const result = await pool.query(
    `SELECT
       r.room_code,
       r.game_mode,
       qs.title AS set_title,
       gs.started_at,
       gs.ended_at,
       (SELECT COUNT(*)::int FROM session_players sp
         WHERE sp.session_id = gs.session_id) AS total_players
     FROM rooms r
     JOIN game_sessions gs ON gs.room_id = r.room_id
     JOIN question_sets qs ON qs.set_id = r.set_id
     WHERE r.host_id = $1
       AND r.status = 'finished'
       AND gs.status = 'finished'
     ORDER BY gs.started_at DESC
     LIMIT 10`,
    [hostId],
  );

  return result.rows;
}

// ลบห้องที่จบแล้วพร้อมผลเกมทั้งหมด กู้คืนไม่ได้ คืน false = ไม่ใช่ห้องของครูคนนี้ หรือยังไม่จบ
export async function deleteFinishedRoom(roomCode: string, hostId: string) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const room = await client.query(
      `SELECT room_id FROM rooms
       WHERE room_code = $1 AND host_id = $2 AND status = 'finished'
       FOR UPDATE`,
      [roomCode, hostId],
    );

    if (!room.rows[0]) {
      await client.query("ROLLBACK");
      return false;
    }

    // ลำดับสำคัญ: session_players อ้าง room_players แบบไม่ลบตาม ต้องลบเกมก่อนห้อง
    await client.query("DELETE FROM game_sessions WHERE room_id = $1", [
      room.rows[0].room_id,
    ]);
    await client.query("DELETE FROM rooms WHERE room_id = $1", [
      room.rows[0].room_id,
    ]);
    await client.query("COMMIT");

    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
