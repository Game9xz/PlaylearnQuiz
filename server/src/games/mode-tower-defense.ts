import type { PoolClient } from "pg";
import { revealAnswer } from "./reveal";
import { finishBoard } from "./finish-board";
import type { Server, Socket } from "socket.io";
import { pool } from "../config/database";

// โหมด tower_defense: ฐานใครฐานมัน ผู้เล่นเดินเกมตามจังหวะของตัวเอง
// ตอบชุดละ 3 ข้อ (ถูกข้อละ 10 เหรียญ) -> สร้างป้อม -> ปล่อยระลอกศัตรู  ครบ 10 ระลอกจบ
// ป้อม 1 ช่อง 1 อัน อัปเกรดได้ถึงเลเวล 3 จ่ายขั้นละเท่าราคาซื้อ ตำแหน่งไม่มีผลกับ HP และคะแนน
// ระลอกที่ n มีพลัง 12 x n  เลือดที่เสีย = พลังศัตรู - พลังป้อมรวม
// จบเกมเมื่อทุกคนเล่นครบหรือฐานพัง หมดเวลา หรือครูกดจบ
// คนที่ยังไม่ครบ ระลอกที่เหลือบุกใส่ป้อมที่มีอยู่ทันที (ไม่ให้คนตอบช้าได้เปรียบ)
// ดาเมจ = พลังป้อมรวมของทุกระลอกที่เจอ (นับส่วนที่เกินแรงศัตรูด้วย) ฐานพังแล้วหยุดสะสม
// คะแนน = ดาเมจ  เล่นจบแล้ว (ครบ 10 ระลอก) จึงบวกโบนัสเลือดฐานที่เหลือ x 5
// อันดับ: เรียงตามคะแนน แล้วระลอกที่รอด แล้วคนเล่นครบก่อนชนะ
// session_players.total_score = คะแนน
//
// Socket Event
//   client -> "td-next"          ขอสถานะปัจจุบัน (เริ่มเกม หลังตอบ หลังระลอก หมดเวลาข้อ หรือต่อกลับ)
//   server -> "td-question"      คำถาม
//   server -> "td-build"         ตอบครบชุดแล้ว สร้างป้อมได้ (มีพลังของระลอกถัดไป)
//   server -> "td-done"          ครบ 10 ระลอกหรือฐานพังแล้ว
//   client -> "submit-answer"    { sessionQuestionId, selectedOptionKey }
//   server -> "answer-result"    { isCorrect, coinsEarned, coins }
//   client -> "td-buy"           { tower: "small" | "medium" | "large", tile: 0-143 }
//   client -> "td-upgrade"       { tile }
//   server -> "td-bought"        สถานะหลังซื้อหรืออัปเกรด
//   client -> "td-wave"          ปล่อยระลอกถัดไป
//   server -> "td-wave-result"   { wave_number, enemy_power, damage, ... }
//   server -> "finish-board"     อันดับระหว่างรอ ส่งเฉพาะคนที่เล่นจบแล้ว (finish-board.ts)
//   server -> "score-updated"    เฉพาะครู (totalScore = คะแนน มี hp ด้วย)
//   server -> "game-finished"    leaderboard มี waves_survived

export const TOTAL_WAVES = 10;
const QUESTIONS_PER_WAVE = 3;
const COINS_PER_CORRECT = 10;
const BASE_HP = 100;
const WAVE_POWER = 12;
const POINTS_PER_HP = 5;

// power = พลังของป้อมที่เลเวล 1, 2, 3
export const TOWERS = {
  small: { cost: 10, power: [5, 11, 17] },
  medium: { cost: 30, power: [18, 38, 58] },
  large: { cost: 60, power: [40, 84, 128] },
} as const;

type TowerType = keyof typeof TOWERS;

const MAX_LEVEL = 3;
// ช่องบนแมพ 16 x 9 (ช่องไหนเป็นถนนหรือน้ำ หน้าเว็บเป็นคนกัน)
const MAP_TILES = 16 * 9;

interface Tower {
  tile: number;
  type: TowerType;
  level: number;
}

// ผู้เล่นหนึ่งคน = หนึ่งแถวใน game_events เก็บสถานะทั้งหมด
const STATE = "td_state";

interface State {
  hp: number;
  coins: number;
  power: number;
  dealt: number; // ดาเมจสะสม
  towers: Tower[];
  wave: number; // ระลอกที่ผ่านไปแล้ว
  in_set: number; // ข้อที่ตอบแล้วในชุดนี้
  answered: number; // ข้อที่ผ่านไปทั้งหมด ใช้เลือกข้อถัดไป
  session_question_id: string | null; // ข้อที่ค้างอยู่
  served_at: string | null;
  waves_survived: number;
  finished_at: string | null; // เวลาที่เล่นจบเอง
}

const newState = (): State => ({
  hp: BASE_HP,
  coins: 0,
  power: 0,
  dealt: 0,
  towers: [],
  wave: 0,
  in_set: 0,
  answered: 0,
  session_question_id: null,
  served_at: null,
  waves_survived: 0,
  finished_at: null,
});

const isDone = (state: State) => state.hp <= 0 || state.wave >= TOTAL_WAVES;

// โบนัสเลือดฐานได้ตอนเล่นจบ (ฐานพังเลือดเป็น 0 จึงไม่ได้)
const scoreOf = (state: State) =>
  state.dealt + (isDone(state) ? state.hp * POINTS_PER_HP : 0);

function hitByWave(state: State) {
  const number = state.wave + 1;
  const enemyPower = WAVE_POWER * number;
  const damage = Math.min(Math.max(enemyPower - state.power, 0), state.hp);

  state.wave = number;
  // ป้อมยิงก่อนฐานพัง ระลอกสุดท้ายจึงยังนับ
  state.dealt += state.power;
  state.hp -= damage;
  if (state.hp > 0) state.waves_survived = number;
  state.in_set = 0;
  state.session_question_id = null;

  return { wave_number: number, enemy_power: enemyPower, damage };
}

// ข้อมูลที่ส่งให้ผู้เล่น
const view = (state: State, gameRemainingMs: number) => ({
  hp: state.hp,
  coins: state.coins,
  power: state.power,
  dealt: state.dealt,
  score: scoreOf(state),
  towers: state.towers,
  wave: state.wave,
  total_waves: TOTAL_WAVES,
  game_remaining_ms: gameRemainingMs,
});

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

interface Game {
  sessionId: string;
  sessionPlayerId: string;
  shuffle: boolean;
  gameRemainingMs: number;
  eventId: string;
  state: State;
}

// Lock game_sessions แบบ SHARE ก่อน session_players เสมอ (ตรงกับตอนจบเกม)
// แล้วทำงานกับสถานะของผู้เล่น และบันทึกกลับเมื่อเรียก save
function withPlayer<T>(
  roomId: string,
  roomPlayerId: string,
  work: (client: PoolClient, game: Game) => Promise<T>,
) {
  return transaction(async (client) => {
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

    if (!session || session.game_remaining_ms <= 0) {
      return fail("NO_ACTIVE_GAME");
    }

    const playerResult = await client.query(
      `SELECT session_player_id
       FROM session_players
       WHERE session_id = $1
         AND room_player_id = $2
       FOR UPDATE`,
      [session.session_id, roomPlayerId],
    );

    if (playerResult.rows.length === 0) return fail("NO_ACTIVE_GAME");

    const sessionPlayerId = playerResult.rows[0].session_player_id;

    let row = (
      await client.query(
        `SELECT event_id, event_data
         FROM game_events
         WHERE session_player_id = $1
           AND event_type = '${STATE}'`,
        [sessionPlayerId],
      )
    ).rows[0];

    if (!row) {
      row = (
        await client.query(
          `INSERT INTO game_events
           (session_id, session_player_id, event_type, event_data)
           VALUES ($1, $2, '${STATE}', $3)
           RETURNING event_id, event_data`,
          [session.session_id, sessionPlayerId, JSON.stringify(newState())],
        )
      ).rows[0];
    }

    return work(client, {
      sessionId: session.session_id,
      sessionPlayerId,
      shuffle: session.shuffle_questions,
      gameRemainingMs: session.game_remaining_ms,
      eventId: row.event_id,
      state: row.event_data as State,
    });
  });
}

async function save(client: PoolClient, eventId: string, state: State) {
  await client.query(
    `UPDATE game_events SET event_data = $2 WHERE event_id = $1`,
    [eventId, JSON.stringify(state)],
  );
}

async function now(client: PoolClient) {
  const result = await client.query(`SELECT clock_timestamp() AS now`);
  return (result.rows[0].now as Date).toISOString();
}

// คำถามที่ค้างอยู่ พร้อมเวลาที่เหลือ
async function getQuestion(client: PoolClient, state: State) {
  const result = await client.query(
    `SELECT
       session_question_id,
       question_text,
       image_url,
       options_snapshot AS options,
       correct_option_key,
       time_limit,
       CEIL(EXTRACT(EPOCH FROM (
         $2::timestamptz + (time_limit * INTERVAL '1 second') - clock_timestamp()
       )) * 1000)::int AS remaining_ms
     FROM session_questions
     WHERE session_question_id = $1`,
    [state.session_question_id, state.served_at],
  );

  return result.rows[0];
}

// ข้อถัดไปตามลำดับของผู้เล่นคนนั้น ครบแล้ววนใหม่
async function serveQuestion(client: PoolClient, game: Game) {
  const result = await client.query(
    `SELECT session_question_id
     FROM session_questions
     WHERE session_id = $1
     ORDER BY
       CASE WHEN $2::boolean
         THEN md5($3::text || ':' || session_question_id::text)
       END,
       question_order
     OFFSET $4 % (SELECT COUNT(*) FROM session_questions WHERE session_id = $1)
     LIMIT 1`,
    [
      game.sessionId,
      game.shuffle,
      String(game.sessionPlayerId),
      game.state.answered,
    ],
  );

  game.state.session_question_id = String(result.rows[0].session_question_id);
  game.state.served_at = await now(client);
}

// ปิดข้อที่ค้างอยู่ (ตอบแล้วหรือหมดเวลา)
function closeQuestion(state: State) {
  state.session_question_id = null;
  state.answered += 1;
  state.in_set += 1;
}

// ---------- ขอสถานะปัจจุบัน ----------
export function getTowerState(roomId: string, roomPlayerId: string) {
  return withPlayer(roomId, roomPlayerId, async (client, game) => {
    const { state } = game;
    const base = () => view(state, game.gameRemainingMs);

    if (isDone(state)) {
      return { event: "td-done", data: base(), sessionId: game.sessionId };
    }

    let question = state.session_question_id
      ? await getQuestion(client, state)
      : undefined;

    // ปล่อยให้หมดเวลา นับเป็นข้อที่ไม่ได้เหรียญ
    if (question && question.remaining_ms <= 0) {
      closeQuestion(state);
      question = undefined;
    }

    if (!question && state.in_set >= QUESTIONS_PER_WAVE) {
      await save(client, game.eventId, state);

      return {
        event: "td-build",
        data: {
          ...base(),
          next_wave_power: WAVE_POWER * (state.wave + 1),
          shop: TOWERS,
        },
      };
    }

    if (!question) {
      await serveQuestion(client, game);
      question = await getQuestion(client, state);
      await save(client, game.eventId, state);
    }

    // ไม่ส่งเฉลย
    const { correct_option_key, ...visible } = question;

    return {
      event: "td-question",
      data: { ...visible, number_in_set: state.in_set + 1, ...base() },
    };
  });
}

// ---------- รับคำตอบ ----------
export function submitTowerAnswer(data: {
  roomId: string;
  roomPlayerId: string;
  sessionQuestionId: number;
  selectedOptionKey: string;
}) {
  return withPlayer(data.roomId, data.roomPlayerId, async (client, game) => {
    const { state } = game;

    if (Number(state.session_question_id) !== data.sessionQuestionId) {
      return fail("QUESTION_NOT_AVAILABLE");
    }

    const question = await getQuestion(client, state);

    if (question.remaining_ms <= 0) return fail("TIME_EXPIRED");

    const options = question.options as { option_key: string }[];

    if (!options.some((o) => o.option_key === data.selectedOptionKey)) {
      return fail("INVALID_OPTION");
    }

    const isCorrect = data.selectedOptionKey === question.correct_option_key;
    const coinsEarned = isCorrect ? COINS_PER_CORRECT : 0;

    // สถานะเก็บแค่ยอดรวม จึงบันทึกคำตอบแยกไว้ใช้ในรายงาน
    await client.query(
      `INSERT INTO game_events
       (session_id, session_player_id, event_type, event_data)
       VALUES ($1, $2, 'td_answer', $3)`,
      [
        game.sessionId,
        game.sessionPlayerId,
        JSON.stringify({
          session_question_id: state.session_question_id,
          selected: data.selectedOptionKey,
          correct: isCorrect,
        }),
      ],
    );

    state.coins += coinsEarned;
    closeQuestion(state);
    await save(client, game.eventId, state);

    const correctKey = question.correct_option_key as string;
    return { isCorrect, coinsEarned, coins: state.coins, correctKey };
  });
}

// สร้างป้อมได้เฉพาะหลังตอบครบชุด
const canBuild = (state: State) =>
  !isDone(state) && state.in_set >= QUESTIONS_PER_WAVE;

// ---------- ซื้อป้อม ----------
export function buyTower(
  roomId: string,
  roomPlayerId: string,
  type: TowerType,
  tile: number,
) {
  return withPlayer(roomId, roomPlayerId, async (client, game) => {
    const { state } = game;

    if (!canBuild(state)) return fail("NOT_BUILDING");
    if (state.towers.some((t) => t.tile === tile)) return fail("TILE_OCCUPIED");
    if (state.coins < TOWERS[type].cost) return fail("NOT_ENOUGH_COINS");

    state.coins -= TOWERS[type].cost;
    state.power += TOWERS[type].power[0];
    state.towers.push({ tile, type, level: 1 });
    await save(client, game.eventId, state);

    return view(state, game.gameRemainingMs);
  });
}

// ---------- อัปเกรดป้อม ----------
export function upgradeTower(
  roomId: string,
  roomPlayerId: string,
  tile: number,
) {
  return withPlayer(roomId, roomPlayerId, async (client, game) => {
    const { state } = game;

    if (!canBuild(state)) return fail("NOT_BUILDING");

    const tower = state.towers.find((t) => t.tile === tile);

    if (!tower) return fail("NO_TOWER");
    if (tower.level >= MAX_LEVEL) return fail("MAX_LEVEL");

    const { cost, power } = TOWERS[tower.type];
    if (state.coins < cost) return fail("NOT_ENOUGH_COINS");

    state.coins -= cost;
    state.power += power[tower.level] - power[tower.level - 1];
    tower.level += 1;
    await save(client, game.eventId, state);

    return view(state, game.gameRemainingMs);
  });
}

// ---------- ระลอกศัตรู ----------
export function startWave(roomId: string, roomPlayerId: string) {
  return withPlayer(roomId, roomPlayerId, async (client, game) => {
    const { state } = game;

    if (!canBuild(state)) return fail("NOT_BUILDING");

    const wave = hitByWave(state);
    if (isDone(state)) state.finished_at = await now(client);
    await save(client, game.eventId, state);

    await client.query(
      `UPDATE session_players SET total_score = $1 WHERE session_player_id = $2`,
      [scoreOf(state), game.sessionPlayerId],
    );

    return {
      sessionId: game.sessionId,
      sessionPlayerId: game.sessionPlayerId,
      finished: isDone(state),
      data: { ...wave, ...view(state, game.gameRemainingMs) },
    };
  });
}

// ---------- อันดับสดสำหรับครู ----------
// total_score ใน session_players ยังเป็น 0 จนกว่าจะโดนระลอกแรก จึงคิดคะแนนจากสถานะ
export async function getTowerStandings(sessionId: string) {
  const result = await pool.query(
    `SELECT
       rp.room_player_id,
       rp.player_name,
       COALESCE((ge.event_data->>'dealt')::int, 0)
         + CASE WHEN COALESCE((ge.event_data->>'wave')::int, 0) >= ${TOTAL_WAVES}
             THEN (ge.event_data->>'hp')::int * ${POINTS_PER_HP}
             ELSE 0
           END AS total_score,
       COALESCE((ge.event_data->>'hp')::int, ${BASE_HP}) AS hp,
       COALESCE((ge.event_data->>'wave')::int, 0) AS wave
     FROM session_players sp
     JOIN room_players rp ON rp.room_player_id = sp.room_player_id
     LEFT JOIN game_events ge
       ON ge.session_player_id = sp.session_player_id
      AND ge.event_type = '${STATE}'
     WHERE sp.session_id = $1
     ORDER BY total_score DESC, rp.room_player_id`,
    [sessionId],
  );

  return result.rows;
}

// ---------- จัดอันดับตอนจบเกม ----------
// เรียกใน Transaction จบเกมที่ Lock game_sessions แล้ว จึงไม่มีคำขออื่นแก้สถานะพร้อมกัน
export async function saveTowerRanks(client: PoolClient, sessionId: number) {
  const result = await client.query(
    `SELECT sp.session_player_id, ge.event_data
     FROM session_players sp
     LEFT JOIN game_events ge
       ON ge.session_player_id = sp.session_player_id
      AND ge.event_type = '${STATE}'
     WHERE sp.session_id = $1`,
    [sessionId],
  );

  const players = result.rows.map((row) => {
    const state: State = row.event_data ?? newState();
    while (!isDone(state)) hitByWave(state);

    return {
      id: row.session_player_id as string,
      score: scoreOf(state),
      hp: state.hp,
      dealt: state.dealt,
      // คนที่ฐานยังอยู่รอดครบ 10 ระลอกทุกคน ค่านี้จึงแยกเฉพาะคนที่ฐานพัง
      survived: state.waves_survived,
      finishedAt: state.finished_at,
    };
  });

  await client.query(
    `UPDATE session_players sp
     SET total_score = ranked.score,
         final_rank = ranked.rank
     FROM (
       SELECT
         id,
         score,
         RANK() OVER (
           ORDER BY
             score DESC,
             survived DESC,
             CASE WHEN hp > 0 THEN "finishedAt" END ASC NULLS LAST
         ) AS rank
       FROM jsonb_to_recordset($1::jsonb)
         AS p(id bigint, score int, hp int, survived int, "finishedAt" timestamptz)
     ) ranked
     WHERE sp.session_player_id = ranked.id`,
    [JSON.stringify(players)],
  );

  // ข้อมูลเสริมที่ส่งไปกับ leaderboard
  return new Map(
    players.map((p) => [
      String(p.id),
      { waves_survived: p.survived, base_hp: p.hp, damage_dealt: p.dealt },
    ]),
  );
}

// ทุกคนใน Session เล่นครบหรือฐานพังแล้ว ($1 = session_id)
const ALL_DONE = `
  NOT EXISTS (
    SELECT 1
    FROM session_players sp
    LEFT JOIN game_events ge
      ON ge.session_player_id = sp.session_player_id
     AND ge.event_type = '${STATE}'
    WHERE sp.session_id = gs.session_id
      AND NOT COALESCE(
        (ge.event_data->>'hp')::int <= 0
        OR (ge.event_data->>'wave')::int >= ${TOTAL_WAVES},
        FALSE
      )
  )`;

// ห้องที่ควรจบแล้ว: หมดเวลา หรือทุกคนเล่นจบ
export async function findEndedTowerGames() {
  const result = await pool.query(
    `SELECT r.room_id, r.room_code
     FROM game_sessions gs
     JOIN rooms r ON r.room_id = gs.room_id
     WHERE gs.status = 'in_progress'
       AND r.game_mode = 'tower_defense'
       AND (
         clock_timestamp() >= gs.started_at + (r.game_minutes * INTERVAL '1 minute')
         OR ${ALL_DONE}
       )`,
  );

  return result.rows as { room_id: string; room_code: string }[];
}

async function isEveryoneDone(sessionId: string) {
  const result = await pool.query(
    `SELECT ${ALL_DONE} AS done FROM game_sessions gs WHERE gs.session_id = $1`,
    [sessionId],
  );

  return result.rows[0].done as boolean;
}

// ---------- อันดับให้คนที่เล่นจบแล้วดูระหว่างรอ ----------
const board = finishBoard(async (sessionId) => {
  const rows = await getTowerStandings(sessionId);

  return rows.map((row) => ({
    room_player_id: row.room_player_id,
    player_name: row.player_name,
    total_score: row.total_score,
    // คะแนนเท่ากันได้อันดับเดียวกัน
    rank: rows.findIndex((r) => r.total_score === row.total_score) + 1,
    done: row.hp <= 0 || row.wave >= TOTAL_WAVES,
    progress: row.wave,
  }));
});

// ---------- Socket ----------
const isTile = (tile: unknown): tile is number =>
  Number.isInteger(tile) && (tile as number) >= 0 && (tile as number) < MAP_TILES;

export async function handleTowerAnswer(
  socket: Socket,
  answer: { sessionQuestionId: number; selectedOptionKey: string },
) {
  const { roomId, roomPlayerId } = socket.data;
  const result = await submitTowerAnswer({ roomId, roomPlayerId, ...answer });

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

export function registerTowerDefenseHandlers(
  io: Server,
  socket: Socket,
  finishGame: (roomId: string, roomCode: string) => Promise<void>,
) {
  // ตรวจว่าเข้าห้อง tower_defense แล้ว และจับ error ให้ทุก event
  const on = (event: string, handler: (data: any) => Promise<void>) => {
    socket.on(event, async (data) => {
      try {
        const { roomId, roomPlayerId, gameMode } = socket.data;

        if (!roomId || !roomPlayerId || gameMode !== "tower_defense") {
          socket.emit("answer-error", {
            message: "You must join a tower defense room first",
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

  on("td-next", async () => {
    const result = await getTowerState(
      socket.data.roomId,
      socket.data.roomPlayerId,
    );

    if ("error" in result) {
      socket.emit("answer-error", { message: result.error });
      return;
    }

    socket.emit(result.event, result.data);
    // รวมตอนต่อกลับหลังเล่นจบ
    if ("sessionId" in result && result.sessionId) {
      await board.join(socket, result.sessionId);
    }
  });

  on("td-buy", async (data) => {
    const tower = data?.tower;

    if (typeof tower !== "string" || !Object.prototype.hasOwnProperty.call(TOWERS, tower)) {
      socket.emit("answer-error", { message: "INVALID_TOWER" });
      return;
    }

    const tile = data?.tile;

    if (!isTile(tile)) {
      socket.emit("answer-error", { message: "INVALID_TILE" });
      return;
    }

    const { roomId, roomPlayerId } = socket.data;
    const result = await buyTower(roomId, roomPlayerId, tower as TowerType, tile);

    if ("error" in result) {
      socket.emit("answer-error", { message: result.error });
      return;
    }

    socket.emit("td-bought", result);
  });

  on("td-upgrade", async (data) => {
    const tile = data?.tile;

    if (!isTile(tile)) {
      socket.emit("answer-error", { message: "INVALID_TILE" });
      return;
    }

    const { roomId, roomPlayerId } = socket.data;
    const result = await upgradeTower(roomId, roomPlayerId, tile);

    if ("error" in result) {
      socket.emit("answer-error", { message: result.error });
      return;
    }

    socket.emit("td-bought", result);
  });

  on("td-wave", async () => {
    const { roomId, roomPlayerId, roomCode, playerName } = socket.data;
    const result = await startWave(roomId, roomPlayerId);

    if ("error" in result) {
      socket.emit("answer-error", { message: result.error });
      return;
    }

    socket.emit("td-wave-result", result.data);

    io.to(`host:${roomCode}`).emit("score-updated", {
      sessionPlayerId: result.sessionPlayerId,
      room_player_id: roomPlayerId,
      playerName,
      totalScore: result.data.score,
      hp: result.data.hp,
      wave: result.data.wave,
    });

    if (result.finished && (await isEveryoneDone(result.sessionId))) {
      await finishGame(roomId, roomCode);
      return;
    }

    if (result.finished) await board.join(socket, result.sessionId);
    board.schedule(io, roomCode, result.sessionId);
  });
}
