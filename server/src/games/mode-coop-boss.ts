import type { PoolClient } from "pg";
import { revealAnswer } from "./reveal";
import type { Server, Socket } from "socket.io";
import { pool } from "../config/database";

// โหมด coop_boss: ทุกคนช่วยกันตีบอสตัวเดียว ผู้เล่นตอบตามจังหวะของตัวเอง คำถามวนซ้ำ
// ตอบถูกตีบอส 100 ถูกติดกันตั้งแต่ข้อที่ 3 ตีได้ 150  บอสไม่สู้กลับ
// ตอบผิดคอมโบขาดและต้องรอ 3 วินาที  หมดเวลาในข้อนั้นคอมโบขาดแต่ไม่ต้องรอ
// HP บอส = จำนวนผู้เล่นตอนเริ่ม x นาที x 300
// HP หมด = ชนะ จบทันที, หมดเวลาเกมหรือครูกดจบก่อน = แพ้
// ดาเมจรายคน = session_players.total_score
//
// Socket Event
//   client -> "coop-next"        ขอสถานะปัจจุบัน (เริ่มเกม หลังตอบ หมดเวลา หรือต่อกลับ)
//   server -> "coop-question"    คำถามของผู้เล่นคนนั้น
//   server -> "coop-wait"        { wait_ms } ยังอยู่ในช่วงรอหลังตอบผิด
//   client -> "submit-answer"    { sessionQuestionId, selectedOptionKey }
//   server -> "answer-result"    { isCorrect, damage, combo, totalScore, wait_ms }
//   client -> "boss-status"      ขอ HP บอส (ครูหรือผู้เล่น)
//   server -> "boss-updated"     { hp, max_hp } ทุกคนในห้อง
//   server -> "score-updated"    เฉพาะครู (totalScore = ดาเมจรวม)
//   server -> "game-finished"    มี boss: { hp, max_hp, defeated }

const DAMAGE = 100;
const COMBO_DAMAGE = 150;
const COMBO_FROM = 3;
const WRONG_WAIT_MS = 3000;
const HP_PER_PLAYER_MINUTE = 300;
// รวมการอัปเดต HP เพื่อไม่ให้ส่งถี่เกินเมื่อคน 150 คนตอบพร้อมกัน
const BROADCAST_DELAY_MS = 500;

// หนึ่งตา = หนึ่งแถวใน game_events
const TURN = "cb_turn";

interface Turn {
  event_id: string;
  session_question_id: string;
  stage: "question" | "done";
  // คอมโบหลังจบตา (ระหว่าง question คือคอมโบที่ยกมาจากตาก่อน)
  combo: number;
  wait_ms: number;
}

// HP สูงสุดนับเฉพาะคนที่อยู่ตอนกดเริ่ม คนที่ต่อเข้ามาทีหลังช่วยตีได้แต่ HP ไม่เพิ่ม
// ($1 = session_id)
const BOSS_QUERY = `
  SELECT
    (COUNT(*) FILTER (WHERE sp.joined_at <= gs.started_at)
      * r.game_minutes * ${HP_PER_PLAYER_MINUTE})::int AS max_hp,
    COALESCE(SUM(sp.total_score), 0)::int AS damage
  FROM game_sessions gs
  JOIN rooms r ON r.room_id = gs.room_id
  JOIN session_players sp ON sp.session_id = gs.session_id
  WHERE gs.session_id = $1
  GROUP BY r.game_minutes`;

export async function getBoss(
  db: Pick<PoolClient, "query">,
  sessionId: string | number,
) {
  const result = await db.query(BOSS_QUERY, [sessionId]);
  const { max_hp = 0, damage = 0 } = result.rows[0] ?? {};

  return {
    hp: Math.max(max_hp - damage, 0) as number,
    max_hp: max_hp as number,
    defeated: max_hp > 0 && damage >= max_hp,
  };
}

// ---------- ตัวช่วย ----------
async function transaction<T>(work: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

const fail = (error: string) => ({ error });

// Lock game_sessions แบบ SHARE ก่อน session_players เสมอ (ตรงกับตอนจบเกม)
async function lockGame(
  client: PoolClient,
  roomId: string,
  roomPlayerId: string,
) {
  const sessionResult = await client.query(
    `SELECT
       gs.session_id,
       r.shuffle_questions,
       CEIL(EXTRACT(EPOCH FROM (
         gs.started_at + (r.game_minutes * INTERVAL '1 minute') - clock_timestamp()
       )) * 1000)::int AS game_remaining_ms
     FROM game_sessions gs
     JOIN rooms r ON r.room_id = gs.room_id
     WHERE gs.room_id = $1
       AND gs.status = 'in_progress'
     FOR SHARE OF gs`,
    [roomId],
  );
  const session = sessionResult.rows[0];

  if (!session || session.game_remaining_ms <= 0) return null;

  const playerResult = await client.query(
    `SELECT session_player_id, total_score
     FROM session_players
     WHERE session_id = $1
       AND room_player_id = $2
     FOR UPDATE`,
    [session.session_id, roomPlayerId],
  );
  const player = playerResult.rows[0];

  if (!player) return null;

  return {
    sessionId: session.session_id as string,
    shuffle: session.shuffle_questions as boolean,
    gameRemainingMs: session.game_remaining_ms as number,
    sessionPlayerId: player.session_player_id as string,
    damage: player.total_score as number,
  };
}

async function getTurn(client: PoolClient, sessionPlayerId: string) {
  const result = await client.query(
    `SELECT
       event_id,
       event_data->>'session_question_id' AS session_question_id,
       event_data->>'stage' AS stage,
       (event_data->>'combo')::int AS combo,
       COALESCE(CEIL(EXTRACT(EPOCH FROM (
         (event_data->>'wait_until')::timestamptz - clock_timestamp()
       )) * 1000), 0)::int AS wait_ms
     FROM game_events
     WHERE session_player_id = $1
       AND event_type = '${TURN}'
     ORDER BY event_id DESC
     LIMIT 1`,
    [sessionPlayerId],
  );

  return result.rows[0] as Turn | undefined;
}

async function getTurnQuestion(client: PoolClient, eventId: string) {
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
       (NOW() <= ge.created_at + (sq.time_limit * INTERVAL '1 second')) AS is_within_time
     FROM game_events ge
     JOIN session_questions sq
       ON sq.session_question_id = (ge.event_data->>'session_question_id')::bigint
     WHERE ge.event_id = $1`,
    [eventId],
  );

  return result.rows[0];
}

async function serveNextQuestion(
  client: PoolClient,
  sessionId: string,
  sessionPlayerId: string,
  shuffle: boolean,
  combo: number,
) {
  // ข้อที่ได้น้อยครั้งที่สุดก่อน จึงได้ครบทุกข้อก่อนเริ่มวนรอบใหม่
  const next = await client.query(
    `SELECT sq.session_question_id
     FROM session_questions sq
     LEFT JOIN game_events ge
       ON ge.session_player_id = $2
      AND ge.event_type = '${TURN}'
      AND (ge.event_data->>'session_question_id')::bigint = sq.session_question_id
     WHERE sq.session_id = $1
     GROUP BY sq.session_question_id
     ORDER BY
       COUNT(ge.event_id),
       CASE WHEN $3::boolean
         THEN md5($4::text || ':' || sq.session_question_id::text || ':' || COUNT(ge.event_id)::text)
       END,
       sq.question_order
     LIMIT 1`,
    [sessionId, sessionPlayerId, shuffle, String(sessionPlayerId)],
  );

  const inserted = await client.query(
    `INSERT INTO game_events
     (session_id, session_player_id, event_type, event_data)
     VALUES ($1, $2, '${TURN}', $3)
     RETURNING event_id`,
    [
      sessionId,
      sessionPlayerId,
      JSON.stringify({
        session_question_id: String(next.rows[0].session_question_id),
        stage: "question",
        combo,
      }),
    ],
  );

  return String(inserted.rows[0].event_id);
}

// ---------- ขอสถานะปัจจุบัน ----------
export function getCoopState(roomId: string, roomPlayerId: string) {
  return transaction(async (client) => {
    const game = await lockGame(client, roomId, roomPlayerId);
    if (!game) return fail("NO_ACTIVE_GAME");

    const boss = await getBoss(client, game.sessionId);
    if (boss.defeated) return fail("BOSS_DEFEATED");

    const turn = await getTurn(client, game.sessionPlayerId);
    const base = {
      damage: game.damage,
      game_remaining_ms: game.gameRemainingMs,
      boss: { hp: boss.hp, max_hp: boss.max_hp },
    };

    if (turn && turn.wait_ms > 0) {
      return {
        event: "coop-wait",
        data: { wait_ms: turn.wait_ms, combo: turn.combo, ...base },
      };
    }

    let question =
      turn?.stage === "question"
        ? await getTurnQuestion(client, turn.event_id)
        : undefined;
    let combo = turn?.combo ?? 0;

    if (!question || question.remaining_ms <= 0) {
      // ปล่อยให้หมดเวลา คอมโบขาด
      if (question) combo = 0;

      const eventId = await serveNextQuestion(
        client,
        game.sessionId,
        game.sessionPlayerId,
        game.shuffle,
        combo,
      );
      question = await getTurnQuestion(client, eventId);
    }

    // ไม่ส่งเฉลย
    const { correct_option_key, is_within_time, ...visible } = question;

    return { event: "coop-question", data: { ...visible, combo, ...base } };
  });
}

// ---------- รับคำตอบ ----------
export function submitCoopAnswer(data: {
  roomId: string;
  roomPlayerId: string;
  sessionQuestionId: number;
  selectedOptionKey: string;
}) {
  return transaction(async (client) => {
    const game = await lockGame(client, data.roomId, data.roomPlayerId);
    if (!game) return fail("NO_ACTIVE_GAME");

    if ((await getBoss(client, game.sessionId)).defeated) {
      return fail("BOSS_DEFEATED");
    }

    const turn = await getTurn(client, game.sessionPlayerId);

    if (
      !turn ||
      Number(turn.session_question_id) !== data.sessionQuestionId
    ) {
      return fail("QUESTION_NOT_AVAILABLE");
    }

    if (turn.stage !== "question") return fail("ALREADY_ANSWERED");

    const question = await getTurnQuestion(client, turn.event_id);

    if (!question.is_within_time) return fail("TIME_EXPIRED");

    const options = question.options as { option_key: string }[];

    if (!options.some((o) => o.option_key === data.selectedOptionKey)) {
      return fail("INVALID_OPTION");
    }

    const isCorrect = data.selectedOptionKey === question.correct_option_key;
    const combo = isCorrect ? turn.combo + 1 : 0;
    const damage = !isCorrect
      ? 0
      : combo >= COMBO_FROM
        ? COMBO_DAMAGE
        : DAMAGE;
    const waitMs = isCorrect ? 0 : WRONG_WAIT_MS;

    await client.query(
      `UPDATE game_events
       SET event_data = event_data || jsonb_build_object(
         'stage', 'done',
         'correct', $2::boolean,
         'selected', $6::text,
         'damage', $3::int,
         'combo', $4::int,
         'wait_until', clock_timestamp() + ($5::int * INTERVAL '1 millisecond')
       )
       WHERE event_id = $1`,
      [
        turn.event_id,
        isCorrect,
        damage,
        combo,
        waitMs,
        data.selectedOptionKey,
      ],
    );

    if (damage > 0) {
      await client.query(
        `UPDATE session_players
         SET total_score = total_score + $1
         WHERE session_player_id = $2`,
        [damage, game.sessionPlayerId],
      );
    }

    return {
      sessionId: game.sessionId,
      sessionPlayerId: game.sessionPlayerId,
      isCorrect,
      damage,
      combo,
      totalScore: game.damage + damage,
      waitMs,
      correctKey: question.correct_option_key as string,
    };
  });
}

// ห้อง coop_boss ที่กำลังเล่นแต่บอสตายแล้วหรือหมดเวลา (กรณีจบเกมตอนตอบไม่สำเร็จ)
export async function findEndedCoopGames() {
  const result = await pool.query(
    `SELECT r.room_id, r.room_code
     FROM game_sessions gs
     JOIN rooms r ON r.room_id = gs.room_id
     WHERE gs.status = 'in_progress'
       AND r.game_mode = 'coop_boss'
       AND (
         clock_timestamp() >= gs.started_at + (r.game_minutes * INTERVAL '1 minute')
         OR (
           SELECT SUM(sp.total_score)
             >= COUNT(*) FILTER (WHERE sp.joined_at <= gs.started_at)
                * r.game_minutes * ${HP_PER_PLAYER_MINUTE}
           FROM session_players sp
           WHERE sp.session_id = gs.session_id
         )
       )`,
  );

  return result.rows as { room_id: string; room_code: string }[];
}

// ---------- Socket ----------
const pendingBroadcasts = new Set<string>();

function broadcastBoss(io: Server, roomCode: string, sessionId: string) {
  if (pendingBroadcasts.has(roomCode)) return;
  pendingBroadcasts.add(roomCode);

  setTimeout(async () => {
    // ลบก่อนอ่าน ดาเมจที่เข้ามาหลังจากนี้จะตั้งรอบใหม่
    pendingBroadcasts.delete(roomCode);

    try {
      const { hp, max_hp } = await getBoss(pool, sessionId);
      io.to(`room:${roomCode}`).emit("boss-updated", { hp, max_hp });
    } catch (error) {
      console.error("Boss update error:", error);
    }
  }, BROADCAST_DELAY_MS);
}

export async function handleCoopAnswer(
  io: Server,
  socket: Socket,
  answer: { sessionQuestionId: number; selectedOptionKey: string },
  finishGame: () => Promise<void>,
) {
  const { roomId, roomPlayerId, roomCode, playerName } = socket.data;
  const result = await submitCoopAnswer({ roomId, roomPlayerId, ...answer });

  if ("error" in result) {
    socket.emit("answer-error", { message: result.error });
    return;
  }

  socket.emit("answer-result", {
    isCorrect: result.isCorrect,
    damage: result.damage,
    combo: result.combo,
    totalScore: result.totalScore,
    wait_ms: result.waitMs,
    ...(await revealAnswer(roomId, result.isCorrect, result.correctKey)),
  });

  if (result.damage === 0) return;

  io.to(`host:${roomCode}`).emit("score-updated", {
    sessionPlayerId: result.sessionPlayerId,
    room_player_id: roomPlayerId,
    playerName,
    totalScore: result.totalScore,
    damage: result.damage,
  });

  // อ่านหลัง COMMIT จึงเห็นดาเมจของคนที่ตอบพร้อมกันครบ
  const { defeated, max_hp } = await getBoss(pool, result.sessionId);

  if (defeated) {
    io.to(`room:${roomCode}`).emit("boss-updated", { hp: 0, max_hp });
    await finishGame();
    return;
  }

  broadcastBoss(io, roomCode, result.sessionId);
}

export function registerCoopBossHandlers(io: Server, socket: Socket) {
  // จับ error ให้ทุก event
  const on = (event: string, handler: () => Promise<void>) => {
    socket.on(event, async () => {
      try {
        await handler();
      } catch (error) {
        console.error(`${event} error:`, error);
        socket.emit("answer-error", { message: "Internal server error" });
      }
    });
  };

  on("coop-next", async () => {
    const { roomId, roomPlayerId, gameMode } = socket.data;

    if (!roomId || !roomPlayerId || gameMode !== "coop_boss") {
      socket.emit("answer-error", {
        message: "You must join a coop boss room first",
      });
      return;
    }

    const result = await getCoopState(roomId, roomPlayerId);

    if ("error" in result) {
      socket.emit("answer-error", { message: result.error });
      return;
    }

    socket.emit(result.event, result.data);
  });

  // ครูเข้าห้องด้วย host-join-room ซึ่งตั้ง roomId ให้เหมือนกัน
  on("boss-status", async () => {
    const result = await pool.query(
      `SELECT gs.session_id
       FROM game_sessions gs
       JOIN rooms r ON r.room_id = gs.room_id
       WHERE gs.room_id = $1
         AND gs.status = 'in_progress'
         AND r.game_mode = 'coop_boss'`,
      [socket.data.roomId ?? null],
    );

    if (result.rows.length === 0) {
      socket.emit("answer-error", { message: "NO_ACTIVE_GAME" });
      return;
    }

    const { hp, max_hp } = await getBoss(pool, result.rows[0].session_id);
    socket.emit("boss-updated", { hp, max_hp });
  });
}
