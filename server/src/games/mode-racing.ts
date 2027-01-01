import type { PoolClient } from "pg";
import { revealAnswer } from "./reveal";
import { finishBoard } from "./finish-board";
import type { Server, Socket } from "socket.io";
import { pool } from "../config/database";

// โหมด racing: ครูกดเริ่มครั้งเดียว ผู้เล่นตอบตามจังหวะของตัวเอง
// ตอบถูกรถขยับ 1 เมตร ตอบผิดหรือหมดเวลาอยู่ที่เดิม ไม่มีโบนัส
// ระยะทาง = session_players.total_score
// ระยะเท่ากัน คนที่ไปถึงก่อนได้อันดับดีกว่า
//
// Socket Event
//   client -> "racing-next"            ขอคำถาม (ตอนเริ่มเกม หลังตอบ หมดเวลา หรือต่อกลับ)
//   server -> "racing-question"        คำถามปัจจุบันของผู้เล่นคนนั้น
//   server -> "racing-done"            ตอบครบทุกข้อแล้ว { distance, total }
//   server -> "finish-board"           อันดับระหว่างรอ ส่งเฉพาะคนที่ตอบครบแล้ว (finish-board.ts)
//   client -> "submit-answer"          { sessionQuestionId, selectedOptionKey }
//   server -> "answer-result"          เฉพาะคนตอบ (ไม่ส่งเฉลย)
//   server -> "score-updated"          เฉพาะครู (totalScore = ระยะทาง)
//   server -> "game-finished"          เมื่อทุกคนตอบครบ หรือครูกดจบเกม

const METERS_PER_CORRECT_ANSWER = 1;

// ข้อมูลที่จำว่าใครได้ข้อไหนไปเมื่อไร เก็บใน game_events
const SERVED = "question_served";

// ---------- จัดอันดับตอนจบเกม ----------
export async function saveRacingRanks(client: PoolClient, sessionId: number) {
  await client.query(
    `UPDATE session_players sp
     SET final_rank = ranked.rank
     FROM (
       SELECT
         p.session_player_id,
         RANK() OVER (
           ORDER BY p.total_score DESC, MAX(a.answered_at) ASC NULLS LAST
         ) AS rank
       FROM session_players p
       LEFT JOIN answers a
         ON a.session_player_id = p.session_player_id
        AND a.is_correct = TRUE
       WHERE p.session_id = $1
       GROUP BY p.session_player_id, p.total_score
     ) ranked
     WHERE sp.session_player_id = ranked.session_player_id`,
    [sessionId],
  );
}

// ---------- ตัวช่วย ----------
// ลำดับ Lock: game_sessions ก่อน session_players (ตรงกับตอนครูจบเกม ไม่ให้ Deadlock)
async function lockPlayer(
  client: PoolClient,
  roomId: string,
  roomPlayerId: string,
) {
  const sessionResult = await client.query(
    `SELECT session_id
     FROM game_sessions
     WHERE room_id = $1
       AND status = 'in_progress'
     FOR SHARE`,
    [roomId],
  );

  if (sessionResult.rows.length === 0) {
    return null;
  }

  const sessionId = sessionResult.rows[0].session_id;

  const playerResult = await client.query(
    `SELECT session_player_id, total_score
     FROM session_players
     WHERE session_id = $1
       AND room_player_id = $2
     FOR UPDATE`,
    [sessionId, roomPlayerId],
  );

  if (playerResult.rows.length === 0) {
    return null;
  }

  return {
    sessionId,
    sessionPlayerId: playerResult.rows[0].session_player_id,
    distance: playerResult.rows[0].total_score as number,
  };
}

// ข้อล่าสุดที่ผู้เล่นได้รับ
async function getLatestServed(
  client: PoolClient,
  sessionId: number,
  sessionPlayerId: number,
) {
  const result = await client.query(
    `SELECT
       sq.session_question_id,
       sq.question_text,
       sq.image_url,
       sq.options_snapshot AS options,
       sq.correct_option_key,
       sq.time_limit,
       CEIL(EXTRACT(EPOCH FROM (
         ge.created_at + (sq.time_limit * INTERVAL '1 second') - clock_timestamp()
       )) * 1000)::int AS remaining_ms,
       (NOW() <= ge.created_at + (sq.time_limit * INTERVAL '1 second')) AS is_within_time,
       EXISTS (
         SELECT 1
         FROM answers a
         WHERE a.session_question_id = sq.session_question_id
           AND a.session_player_id = $2
       ) AS answered
     FROM game_events ge
     JOIN session_questions sq
       ON sq.session_question_id = (ge.event_data->>'session_question_id')::bigint
     WHERE ge.session_id = $1
       AND ge.session_player_id = $2
       AND ge.event_type = '${SERVED}'
     ORDER BY ge.event_id DESC
     LIMIT 1`,
    [sessionId, sessionPlayerId],
  );

  return result.rows[0] ?? null;
}

async function getProgress(
  client: PoolClient,
  sessionId: number,
  sessionPlayerId: number,
) {
  const result = await client.query(
    `SELECT
       (SELECT COUNT(*)::int FROM session_questions WHERE session_id = $1) AS total,
       (SELECT COUNT(*)::int FROM game_events
         WHERE session_id = $1
           AND session_player_id = $2
           AND event_type = '${SERVED}') AS served`,
    [sessionId, sessionPlayerId],
  );

  return result.rows[0] as { total: number; served: number };
}

// ---------- ขอคำถาม ----------
export async function getRacingQuestion(roomId: string, roomPlayerId: string) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const player = await lockPlayer(client, roomId, roomPlayerId);

    if (!player) {
      await client.query("ROLLBACK");
      return { status: "NO_ACTIVE_GAME" as const };
    }

    const { sessionId, sessionPlayerId, distance } = player;
    let current = await getLatestServed(client, sessionId, sessionPlayerId);

    // ยังมีข้อที่ค้างอยู่ (ยังไม่ตอบและยังไม่หมดเวลา) ส่งข้อเดิม เวลาเดินต่อ
    if (!current || current.answered || current.remaining_ms <= 0) {
      // ครูเลือกไว้ตอนสร้างห้อง
      const roomResult = await client.query(
        `SELECT shuffle_questions FROM rooms WHERE room_id = $1`,
        [roomId],
      );
      const shuffle = roomResult.rows[0].shuffle_questions;

      // สุ่ม: ลำดับต่างกันรายคน แต่คนเดิมได้ลำดับเดิมเสมอ
      const nextResult = await client.query(
        `SELECT sq.session_question_id
         FROM session_questions sq
         WHERE sq.session_id = $1
           AND NOT EXISTS (
             SELECT 1
             FROM game_events ge
             WHERE ge.session_id = $1
               AND ge.session_player_id = $2
               AND ge.event_type = '${SERVED}'
               AND (ge.event_data->>'session_question_id')::bigint = sq.session_question_id
           )
         ORDER BY
           CASE WHEN $3::boolean
             THEN md5($4::text || ':' || sq.session_question_id::text)
           END,
           sq.question_order
         LIMIT 1`,
        [sessionId, sessionPlayerId, shuffle, String(sessionPlayerId)],
      );

      if (nextResult.rows.length === 0) {
        const { total } = await getProgress(client, sessionId, sessionPlayerId);
        await client.query("COMMIT");
        return { status: "DONE" as const, sessionId, distance, total };
      }

      await client.query(
        `INSERT INTO game_events
         (session_id, session_player_id, event_type, event_data)
         VALUES ($1, $2, '${SERVED}', $3)`,
        [
          sessionId,
          sessionPlayerId,
          JSON.stringify({
            session_question_id: nextResult.rows[0].session_question_id,
          }),
        ],
      );

      current = await getLatestServed(client, sessionId, sessionPlayerId);
    }

    const progress = await getProgress(client, sessionId, sessionPlayerId);

    await client.query("COMMIT");

    return {
      status: "QUESTION" as const,
      // ไม่ส่งเฉลย
      sessionId,
      question: {
        session_question_id: current.session_question_id,
        question_text: current.question_text,
        image_url: current.image_url,
        options: current.options,
        time_limit: current.time_limit,
        remaining_ms: current.remaining_ms,
        question_number: progress.served,
        total_questions: progress.total,
        distance,
      },
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// ---------- รับคำตอบ ----------
export async function submitRacingAnswer(data: {
  roomId: string;
  roomPlayerId: string;
  sessionQuestionId: number;
  selectedOptionKey: string;
}) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const player = await lockPlayer(client, data.roomId, data.roomPlayerId);

    if (!player) {
      await client.query("ROLLBACK");
      return { status: "NO_ACTIVE_GAME" as const };
    }

    const { sessionId, sessionPlayerId, distance } = player;
    const current = await getLatestServed(client, sessionId, sessionPlayerId);

    // ตอบได้เฉพาะข้อที่ตัวเองได้รับล่าสุด
    if (
      !current ||
      Number(current.session_question_id) !== data.sessionQuestionId
    ) {
      await client.query("ROLLBACK");
      return { status: "QUESTION_NOT_AVAILABLE" as const };
    }

    if (current.answered) {
      await client.query("ROLLBACK");
      return { status: "ALREADY_ANSWERED" as const };
    }

    if (!current.is_within_time) {
      await client.query("ROLLBACK");
      return { status: "TIME_EXPIRED" as const };
    }

    const options = current.options as { option_key: string }[];

    if (!options.some((o) => o.option_key === data.selectedOptionKey)) {
      await client.query("ROLLBACK");
      return { status: "INVALID_OPTION" as const };
    }

    const isCorrect = data.selectedOptionKey === current.correct_option_key;
    const meters = isCorrect ? METERS_PER_CORRECT_ANSWER : 0;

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
        sessionPlayerId,
        data.selectedOptionKey,
        isCorrect,
        meters,
      ],
    );

    await client.query(
      `UPDATE session_players
       SET total_score = total_score + $1
       WHERE session_player_id = $2`,
      [meters, sessionPlayerId],
    );

    const progress = await getProgress(client, sessionId, sessionPlayerId);

    await client.query("COMMIT");

    return {
      status: "ANSWER_SUBMITTED" as const,
      sessionId,
      sessionPlayerId,
      isCorrect,
      scoreEarned: meters,
      totalScore: distance + meters,
      correctKey: current.correct_option_key as string,
      finished: progress.served >= progress.total,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// ทุกคนใน Session ตอบครบ (หรือหมดเวลา) ทุกข้อแล้วหรือยัง
export async function isRaceComplete(sessionId: number) {
  const result = await pool.query(
    `SELECT NOT EXISTS (
       SELECT 1
       FROM session_players sp
       WHERE sp.session_id = $1
         AND (
           SELECT COUNT(*)
           FROM game_events ge
           JOIN session_questions sq
             ON sq.session_question_id = (ge.event_data->>'session_question_id')::bigint
           WHERE ge.session_id = $1
             AND ge.session_player_id = sp.session_player_id
             AND ge.event_type = '${SERVED}'
             AND (
               clock_timestamp() > ge.created_at + (sq.time_limit * INTERVAL '1 second')
               OR EXISTS (
                 SELECT 1
                 FROM answers a
                 WHERE a.session_question_id = sq.session_question_id
                   AND a.session_player_id = sp.session_player_id
               )
             )
         ) < (SELECT COUNT(*) FROM session_questions WHERE session_id = $1)
     ) AS complete`,
    [sessionId],
  );

  return result.rows[0].complete as boolean;
}

// ---------- อันดับให้คนที่ตอบครบแล้วดูระหว่างรอ ----------
// จัดอันดับแบบเดียวกับตอนจบเกม และนับ "จบแล้ว" แบบเดียวกับ isRaceComplete
const board = finishBoard(async (sessionId) => {
  const result = await pool.query(
    `SELECT
       rp.room_player_id,
       rp.player_name,
       sp.total_score,
       RANK() OVER (
         ORDER BY sp.total_score DESC, (
           SELECT MAX(a.answered_at) FROM answers a
           WHERE a.session_player_id = sp.session_player_id AND a.is_correct
         ) ASC NULLS LAST
       )::int AS rank,
       served.closed >= (
         SELECT COUNT(*) FROM session_questions WHERE session_id = $1
       ) AS done,
       served.count AS progress
     FROM session_players sp
     JOIN room_players rp ON rp.room_player_id = sp.room_player_id
     CROSS JOIN LATERAL (
       SELECT
         COUNT(*)::int AS count,
         COUNT(*) FILTER (
           WHERE clock_timestamp() > ge.created_at + (sq.time_limit * INTERVAL '1 second')
             OR EXISTS (
               SELECT 1 FROM answers a
               WHERE a.session_question_id = sq.session_question_id
                 AND a.session_player_id = sp.session_player_id
             )
         )::int AS closed
       FROM game_events ge
       JOIN session_questions sq
         ON sq.session_question_id = (ge.event_data->>'session_question_id')::bigint
       WHERE ge.session_id = $1
         AND ge.session_player_id = sp.session_player_id
         AND ge.event_type = '${SERVED}'
     ) served
     WHERE sp.session_id = $1
     ORDER BY rank, rp.room_player_id`,
    [sessionId],
  );

  return result.rows;
});

// ---------- Socket ----------
// finishGame มาจาก server.ts (จบเกมและแจ้งทุกคนในห้อง)
type FinishGame = () => Promise<void>;

export async function handleRacingNext(
  io: Server,
  socket: Socket,
  finishGame: FinishGame,
) {
  const result = await getRacingQuestion(
    socket.data.roomId,
    socket.data.roomPlayerId,
  );

  if (result.status === "NO_ACTIVE_GAME") {
    socket.emit("answer-error", { message: result.status });
    return;
  }

  if (result.status === "QUESTION") {
    socket.emit("racing-question", result.question);
    board.schedule(io, socket.data.roomCode, result.sessionId);
    return;
  }

  socket.emit("racing-done", { distance: result.distance, total: result.total });

  // ข้อสุดท้ายอาจจบด้วยการหมดเวลา จึงต้องตรวจตรงนี้ด้วย
  if (await isRaceComplete(result.sessionId)) {
    await finishGame();
    return;
  }

  await board.join(socket, result.sessionId);
  board.schedule(io, socket.data.roomCode, result.sessionId);
}

export async function handleRacingAnswer(
  io: Server,
  socket: Socket,
  answer: { sessionQuestionId: number; selectedOptionKey: string },
  finishGame: FinishGame,
) {
  const { roomId, roomPlayerId, roomCode, playerName } = socket.data;

  const result = await submitRacingAnswer({ roomId, roomPlayerId, ...answer });

  if (result.status !== "ANSWER_SUBMITTED") {
    socket.emit("answer-error", { message: result.status });
    return;
  }

  socket.emit("answer-result", {
    isCorrect: result.isCorrect,
    scoreEarned: result.scoreEarned,
    totalScore: result.totalScore,
    finished: result.finished,
    ...(await revealAnswer(roomId, result.isCorrect, result.correctKey)),
  });

  io.to(`host:${roomCode}`).emit("score-updated", {
    sessionPlayerId: result.sessionPlayerId,
    room_player_id: roomPlayerId,
    playerName,
    totalScore: result.totalScore,
    finished: result.finished,
  });

  if (result.finished && (await isRaceComplete(result.sessionId))) {
    await finishGame();
    return;
  }

  if (result.finished) await board.join(socket, result.sessionId);
  board.schedule(io, roomCode, result.sessionId);
}
