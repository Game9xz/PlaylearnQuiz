import { randomInt } from "crypto";
import { revealAnswer } from "./reveal";
import type { PoolClient } from "pg";
import type { Server, Socket } from "socket.io";
import { pool } from "../config/database";

// โหมด gold_quest: ครูกดเริ่มครั้งเดียว ผู้เล่นตอบตามจังหวะของตัวเอง คำถามวนซ้ำจนหมดเวลา
// ตอบถูกได้เลือกหีบ 1 ใบจาก 3 ใบ ผลของหีบสุ่มที่ Server
// ทอง = session_players.total_score  ทองเท่ากันได้อันดับเดียวกัน
//
// Socket Event (ฝั่งผู้เล่น)
//   client -> "gold-next"        ขอสถานะปัจจุบัน (เริ่มเกม หลังจบตา หมดเวลา หรือต่อกลับ)
//   server -> "gold-question" | "gold-chests" | "gold-targets"
//   client -> "submit-answer"    { sessionQuestionId, selectedOptionKey }
//   server -> "answer-result"    { isCorrect, chests, totalScore }
//   client -> "gold-open-chest"  { chest: 1-3 }
//   server -> "gold-chest-result" { reward, amount, totalScore } (reward = steal จะตามด้วย "gold-targets")
//   client -> "gold-steal"       { roomPlayerId }
//   server -> "gold-steal-result" { from, amount, totalScore }
//   server -> "gold-stolen"      ส่งให้คนที่ถูกขโมย { by, amount, totalScore }
//   server -> "score-updated"    เฉพาะครู (ผู้เล่นได้ทองตัวเองจากผลหีบ/ขโมยอยู่แล้ว)
//   server -> "game-finished"    หมดเวลา หรือครูกดจบ

export const CHEST_COUNT = 3;
const STEAL_RATE = 0.25;
const TARGET_COUNT = 3;

// รางวัลในหีบ (chance รวมกันได้ 100)
const CHEST_TABLE = [
  { reward: "gold", amount: 10, chance: 30 },
  { reward: "gold", amount: 25, chance: 20 },
  { reward: "gold", amount: 50, chance: 10 },
  { reward: "gold", amount: 100, chance: 10 },
  { reward: "steal", amount: 0, chance: 15 },
  { reward: "nothing", amount: 0, chance: 15 },
] as const;

// หนึ่งตา = หนึ่งแถวใน game_events แล้วอัปเดต stage ไปเรื่อยๆ
const TURN = "gq_turn";

type Stage = "question" | "chest" | "steal" | "done";

interface Turn {
  event_id: string;
  stage: Stage;
  targets: string[]; // session_player_id ที่เลือกขโมยได้
  session_question_id: string;
}

function rollChest() {
  let roll = randomInt(100);

  for (const item of CHEST_TABLE) {
    if (roll < item.chance) return item;
    roll -= item.chance;
  }

  return CHEST_TABLE[CHEST_TABLE.length - 1];
}

// ---------- ตัวช่วย ----------
// Lock game_sessions แบบ SHARE ก่อนเสมอ (ครูจบเกมใช้ FOR UPDATE) และตรวจว่ายังไม่หมดเวลา
async function lockSession(client: PoolClient, roomId: string) {
  const result = await client.query(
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

  const session = result.rows[0];

  if (!session || session.game_remaining_ms <= 0) {
    return null;
  }

  return session as {
    session_id: string;
    shuffle_questions: boolean;
    game_remaining_ms: number;
  };
}

async function lockPlayer(
  client: PoolClient,
  sessionId: string,
  roomPlayerId: string,
) {
  const result = await client.query(
    `SELECT session_player_id, total_score
     FROM session_players
     WHERE session_id = $1
       AND room_player_id = $2
     FOR UPDATE`,
    [sessionId, roomPlayerId],
  );

  return result.rows[0] as
    | { session_player_id: string; total_score: number }
    | undefined;
}

async function getTurn(client: PoolClient, sessionPlayerId: string) {
  const result = await client.query(
    `SELECT
       event_id,
       event_data->>'stage' AS stage,
       COALESCE(event_data->'targets', '[]'::jsonb) AS targets,
       event_data->>'session_question_id' AS session_question_id
     FROM game_events
     WHERE session_player_id = $1
       AND event_type = '${TURN}'
     ORDER BY event_id DESC
     LIMIT 1`,
    [sessionPlayerId],
  );

  return result.rows[0] as Turn | undefined;
}

async function updateTurn(
  client: PoolClient,
  eventId: string,
  changes: object,
) {
  await client.query(
    `UPDATE game_events
     SET event_data = event_data || $2::jsonb
     WHERE event_id = $1`,
    [eventId, JSON.stringify(changes)],
  );
}

// คำถามของตานั้น พร้อมเวลาที่เหลือ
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
      }),
    ],
  );

  return String(inserted.rows[0].event_id);
}

async function getTargets(client: PoolClient, sessionPlayerIds: string[]) {
  const result = await client.query(
    `SELECT rp.room_player_id, rp.player_name, sp.total_score AS gold
     FROM session_players sp
     JOIN room_players rp ON rp.room_player_id = sp.room_player_id
     WHERE sp.session_player_id = ANY($1::bigint[])
     ORDER BY sp.session_player_id`,
    [sessionPlayerIds],
  );

  return result.rows;
}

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

// ---------- ขอสถานะปัจจุบัน ----------
export function getGoldState(roomId: string, roomPlayerId: string) {
  return transaction(async (client) => {
    const session = await lockSession(client, roomId);
    if (!session) return fail("NO_ACTIVE_GAME");

    const player = await lockPlayer(client, session.session_id, roomPlayerId);
    if (!player) return fail("NO_ACTIVE_GAME");

    const base = {
      gold: player.total_score,
      game_remaining_ms: session.game_remaining_ms,
    };
    const turn = await getTurn(client, player.session_player_id);

    // ค้างเลือกหีบหรือเลือกเป้าหมายอยู่ ให้ทำต่อ
    if (turn?.stage === "chest") {
      return {
        event: "gold-chests",
        data: { chests: CHEST_COUNT, ...base },
      };
    }

    if (turn?.stage === "steal") {
      return {
        event: "gold-targets",
        data: { targets: await getTargets(client, turn.targets), ...base },
      };
    }

    let question =
      turn?.stage === "question"
        ? await getTurnQuestion(client, turn.event_id)
        : undefined;

    if (!question || question.remaining_ms <= 0) {
      const eventId = await serveNextQuestion(
        client,
        session.session_id,
        player.session_player_id,
        session.shuffle_questions,
      );
      question = await getTurnQuestion(client, eventId);
    }

    // ไม่ส่งเฉลย
    const { correct_option_key, is_within_time, ...visible } = question;

    return { event: "gold-question", data: { ...visible, ...base } };
  });
}

// ---------- รับคำตอบ ----------
export function submitGoldAnswer(data: {
  roomId: string;
  roomPlayerId: string;
  sessionQuestionId: number;
  selectedOptionKey: string;
}) {
  return transaction(async (client) => {
    const session = await lockSession(client, data.roomId);
    if (!session) return fail("NO_ACTIVE_GAME");

    const player = await lockPlayer(
      client,
      session.session_id,
      data.roomPlayerId,
    );
    if (!player) return fail("NO_ACTIVE_GAME");

    const turn = await getTurn(client, player.session_player_id);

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

    await updateTurn(client, turn.event_id, {
      stage: isCorrect ? "chest" : "done",
      correct: isCorrect,
      selected: data.selectedOptionKey,
    });

    return {
      isCorrect,
      chests: isCorrect ? CHEST_COUNT : 0,
      totalScore: player.total_score,
      correctKey: question.correct_option_key as string,
    };
  });
}

// ---------- เปิดหีบ ----------
export function openGoldChest(roomId: string, roomPlayerId: string) {
  return transaction(async (client) => {
    const session = await lockSession(client, roomId);
    if (!session) return fail("NO_ACTIVE_GAME");

    const player = await lockPlayer(client, session.session_id, roomPlayerId);
    if (!player) return fail("NO_ACTIVE_GAME");

    const turn = await getTurn(client, player.session_player_id);
    if (turn?.stage !== "chest") return fail("NO_CHEST_TO_OPEN");

    const chest = rollChest();
    let reward: "gold" | "steal" | "nothing" = chest.reward;
    let targets: { session_player_id: string }[] = [];

    if (reward === "steal") {
      const found = await client.query(
        `SELECT session_player_id
         FROM session_players
         WHERE session_id = $1
           AND session_player_id <> $2
           AND total_score > 0
         ORDER BY random()
         LIMIT ${TARGET_COUNT}`,
        [session.session_id, player.session_player_id],
      );
      targets = found.rows;

      // ยังไม่มีใครมีทองให้ขโมย
      if (targets.length === 0) reward = "nothing";
    }

    const targetIds = targets.map((t) => String(t.session_player_id));

    await updateTurn(client, turn.event_id, {
      stage: reward === "steal" ? "steal" : "done",
      reward,
      amount: chest.amount,
      targets: targetIds,
    });

    if (chest.amount > 0) {
      await client.query(
        `UPDATE session_players
         SET total_score = total_score + $1
         WHERE session_player_id = $2`,
        [chest.amount, player.session_player_id],
      );
    }

    return {
      sessionPlayerId: player.session_player_id,
      reward,
      amount: chest.amount,
      totalScore: player.total_score + chest.amount,
      targets:
        reward === "steal" ? await getTargets(client, targetIds) : undefined,
    };
  });
}

// ---------- ขโมยทอง ----------
export function stealGold(
  roomId: string,
  roomPlayerId: string,
  targetRoomPlayerId: string,
) {
  return transaction(async (client) => {
    const session = await lockSession(client, roomId);
    if (!session) return fail("NO_ACTIVE_GAME");

    // Lock ทั้งสองคนพร้อมกันตามลำดับ id กัน Deadlock เมื่อขโมยกันเอง
    const locked = await client.query(
      `SELECT session_player_id, room_player_id, total_score
       FROM session_players
       WHERE session_id = $1
         AND room_player_id = ANY($2::bigint[])
       ORDER BY session_player_id
       FOR UPDATE`,
      [session.session_id, [roomPlayerId, targetRoomPlayerId]],
    );

    const find = (id: string) =>
      locked.rows.find((row) => String(row.room_player_id) === id);
    const thief = find(roomPlayerId);
    const victim = find(targetRoomPlayerId);

    if (!thief) return fail("NO_ACTIVE_GAME");

    const turn = await getTurn(client, thief.session_player_id);
    if (turn?.stage !== "steal") return fail("NO_STEAL_AVAILABLE");

    if (!victim || !turn.targets.includes(String(victim.session_player_id))) {
      return fail("INVALID_TARGET");
    }

    const amount = Math.ceil(victim.total_score * STEAL_RATE);

    await client.query(
      `UPDATE session_players
       SET total_score = total_score + CASE
         WHEN session_player_id = $1 THEN $3::int
         ELSE -$3::int
       END
       WHERE session_player_id IN ($1, $2)`,
      [thief.session_player_id, victim.session_player_id, amount],
    );

    await updateTurn(client, turn.event_id, {
      stage: "done",
      stolen_from: victim.session_player_id,
      amount,
    });

    return {
      amount,
      thiefSessionPlayerId: thief.session_player_id,
      totalScore: thief.total_score + amount,
      victimSessionPlayerId: victim.session_player_id,
      victimRoomPlayerId: String(victim.room_player_id),
      victimScore: victim.total_score - amount,
    };
  });
}

// ห้อง gold_quest ที่หมดเวลาแล้วแต่ยังไม่จบ
export async function findExpiredGoldGames() {
  const result = await pool.query(
    `SELECT r.room_id, r.room_code
     FROM game_sessions gs
     JOIN rooms r ON r.room_id = gs.room_id
     WHERE gs.status = 'in_progress'
       AND r.game_mode = 'gold_quest'
       AND clock_timestamp() >= gs.started_at + (r.game_minutes * INTERVAL '1 minute')`,
  );

  return result.rows as { room_id: string; room_code: string }[];
}

// ---------- Socket ----------
function announceScore(
  io: Server,
  socket: Socket,
  player: {
    sessionPlayerId: string;
    roomPlayerId: string;
    playerName: string;
    totalScore: number;
  },
) {
  io.to(`host:${socket.data.roomCode}`).emit("score-updated", {
    sessionPlayerId: player.sessionPlayerId,
    room_player_id: player.roomPlayerId,
    playerName: player.playerName,
    totalScore: player.totalScore,
  });
}

export async function handleGoldAnswer(
  socket: Socket,
  answer: { sessionQuestionId: number; selectedOptionKey: string },
) {
  const { roomId, roomPlayerId } = socket.data;
  const result = await submitGoldAnswer({ roomId, roomPlayerId, ...answer });

  if ("error" in result) {
    socket.emit("answer-error", { message: result.error });
    return;
  }

  const { correctKey, ...visible } = result;
  socket.emit("answer-result", {
    ...visible,
    ...(await revealAnswer(roomId, visible.isCorrect, correctKey)),
  });
}

export function registerGoldQuestHandlers(io: Server, socket: Socket) {
  // ตรวจว่าเข้าห้อง gold_quest แล้ว และจับ error ให้ทุก event
  const on = (event: string, handler: (data: any) => Promise<void>) => {
    socket.on(event, async (data) => {
      try {
        const { roomId, roomPlayerId, gameMode } = socket.data;

        if (!roomId || !roomPlayerId || gameMode !== "gold_quest") {
          socket.emit("answer-error", {
            message: "You must join a gold quest room first",
          });
          return;
        }

        await handler(data);
      } catch (error) {
        console.error(`${event} error:`, error);
        socket.emit("answer-error", { message: "Internal server error" });
      }
    });
  };

  on("gold-next", async () => {
    const result = await getGoldState(
      socket.data.roomId,
      socket.data.roomPlayerId,
    );

    if ("error" in result) {
      socket.emit("answer-error", { message: result.error });
      return;
    }

    socket.emit(result.event, result.data);
  });

  on("gold-open-chest", async (data) => {
    const chest = data?.chest;

    if (!Number.isInteger(chest) || chest < 1 || chest > CHEST_COUNT) {
      socket.emit("answer-error", { message: "INVALID_CHEST" });
      return;
    }

    const { roomId, roomPlayerId, playerName } = socket.data;
    const result = await openGoldChest(roomId, roomPlayerId);

    if ("error" in result) {
      socket.emit("answer-error", { message: result.error });
      return;
    }

    socket.emit("gold-chest-result", {
      chest,
      reward: result.reward,
      amount: result.amount,
      totalScore: result.totalScore,
    });

    if (result.targets) {
      socket.emit("gold-targets", { targets: result.targets });
    }

    if (result.amount > 0) {
      announceScore(io, socket, {
        sessionPlayerId: result.sessionPlayerId,
        roomPlayerId,
        playerName,
        totalScore: result.totalScore,
      });
    }
  });

  on("gold-steal", async (data) => {
    const target = String(data?.roomPlayerId);
    const { roomId, roomPlayerId, roomCode, playerName } = socket.data;

    if (!/^[1-9]\d*$/.test(target) || target === roomPlayerId) {
      socket.emit("answer-error", { message: "INVALID_TARGET" });
      return;
    }

    const result = await stealGold(roomId, roomPlayerId, target);

    if ("error" in result) {
      socket.emit("answer-error", { message: result.error });
      return;
    }

    // แจ้งคนที่ถูกขโมย (อาจเปิดหลายแท็บ)
    const sockets = await io.in(`room:${roomCode}`).fetchSockets();
    const victims = sockets.filter((s) => s.data.roomPlayerId === target);
    const victimName = victims[0]?.data.playerName;

    for (const victim of victims) {
      victim.emit("gold-stolen", {
        by: playerName,
        amount: result.amount,
        totalScore: result.victimScore,
      });
    }

    socket.emit("gold-steal-result", {
      from: target,
      amount: result.amount,
      totalScore: result.totalScore,
    });

    announceScore(io, socket, {
      sessionPlayerId: result.thiefSessionPlayerId,
      roomPlayerId,
      playerName,
      totalScore: result.totalScore,
    });
    announceScore(io, socket, {
      sessionPlayerId: result.victimSessionPlayerId,
      roomPlayerId: target,
      playerName: victimName,
      totalScore: result.victimScore,
    });
  });
}
