import { createHash, randomBytes, randomInt } from "crypto";
import { pool } from "../config/database";
import { BASE_POINTS } from "../games/mode-classic";
import { saveRacingRanks } from "../games/mode-racing";
import { getBoss } from "../games/mode-coop-boss";
import {
  saveTowerRanks,
  getTowerStandings,
} from "../games/mode-tower-defense";

export type GameMode =
  | "classic"
  | "racing"
  | "gold_quest"
  | "coop_boss"
  | "tower_defense";

export interface CreateRoomInput {
  hostId: string;
  setId: string;
  gameMode: GameMode;
  shuffleQuestions: boolean;
  gameMinutes: number;
  showAnswer: boolean;
  autoNextSeconds: number | null;
}

type StartGameSessionResult =
  | { status: "ROOM_NOT_FOUND" }
  | { status: "ROOM_NOT_WAITING" }
  | { status: "NO_QUESTIONS" }
  | { status: "SET_BLOCKED" }
  | { status: "NO_PLAYERS" }
  | { status: "INVALID_QUESTION_DATA" }
  | {
      status: "SUCCESS";
      session: {
        session_id: number;
        room_id: number;
        session_number: number;
        status: string;
      };
      total_players: number;
      total_questions: number;
    };

export async function createRoom(data: CreateRoomInput) {
  // 1. ตรวจสอบว่า Teacher มีสิทธิ์ใช้ Question Set นี้
  const questionSet = await pool.query(
    `SELECT set_id, is_blocked
     FROM question_sets
     WHERE set_id = $1
       AND (user_id = $2 OR is_public = TRUE)`,
    [data.setId, data.hostId],
  );

  if (questionSet.rows.length === 0) {
    return { status: "SET_NOT_FOUND" };
  }

  // ชุดที่ admin ถอดใช้เปิดห้องไม่ได้ แม้เป็นเจ้าของ
  if (questionSet.rows[0].is_blocked) {
    return { status: "SET_BLOCKED" };
  }

  // 2. สร้าง Room Code และบันทึกห้อง
  // หากรหัสซ้ำ ให้สุ่มใหม่ได้สูงสุด 5 ครั้ง
  for (let attempt = 0; attempt < 5; attempt++) {
    const roomCode = randomBytes(4).toString("hex").toUpperCase();

    try {
      const result = await pool.query(
        `INSERT INTO rooms (
          host_id,
          set_id,
          room_code,
          game_mode,
          shuffle_questions,
          game_minutes,
          show_answer,
          auto_next_seconds,
          status
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'waiting')
        RETURNING
          room_id,
          host_id,
          set_id,
          room_code,
          game_mode,
          shuffle_questions,
          game_minutes,
          show_answer,
          auto_next_seconds,
          status,
          created_at`,
        [
          data.hostId,
          data.setId,
          roomCode,
          data.gameMode,
          data.shuffleQuestions,
          data.gameMinutes,
          data.showAnswer,
          data.autoNextSeconds,
        ],
      );

      return {
        status: "CREATED",
        room: result.rows[0],
      };
    } catch (error: any) {
      // PostgreSQL error code 23505 = Unique Violation
      if (error.code === "23505" && attempt < 4) {
        continue;
      }

      throw error;
    }
  }

  throw new Error("Unable to generate unique room code");
}

export async function getRoomDetails(roomCode: string, hostId: string) {
  const result = await pool.query(
    `SELECT
        room_id,
        host_id,
        set_id,
        room_code,
        game_mode,
        shuffle_questions,
        game_minutes,
        show_answer,
        auto_next_seconds,
        status,
        created_at
     FROM rooms
     WHERE room_code = $1
       AND host_id = $2`,
    [roomCode, hostId],
  );

  if (result.rows.length === 0) {
    return null;
  }

  return result.rows[0];
}

export interface JoinRoomInput {
  roomCode: string;
  playerName: string;
}

export const MAX_PLAYERS_PER_ROOM = 150;

export async function joinRoom(data: JoinRoomInput) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // 1. ตรวจสอบว่าห้องมีอยู่และยังเปิดรับผู้เล่น
    const roomResult = await client.query(
      `SELECT room_id, status
       FROM rooms
       WHERE room_code = $1
       FOR UPDATE`,
      [data.roomCode],
    );

    if (roomResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return { status: "ROOM_NOT_FOUND" };
    }

    const room = roomResult.rows[0];

    if (room.status !== "waiting") {
      await client.query("ROLLBACK");
      return { status: "ROOM_NOT_JOINABLE" };
    }

    // นับผู้เล่นทุกสถานะ เพราะคนที่หลุดยังกลับเข้ามาด้วย Token เดิมได้
    // (ห้องถูก Lock อยู่ คำขอ join พร้อมกันจึงตรวจทีละคำขอ)
    const playerCheck = await client.query(
      `SELECT
         COUNT(*)::int AS total,
         COALESCE(BOOL_OR(LOWER(player_name) = LOWER($2)), FALSE) AS name_taken
       FROM room_players
       WHERE room_id = $1`,
      [room.room_id, data.playerName],
    );

    if (playerCheck.rows[0].name_taken) {
      await client.query("ROLLBACK");
      return { status: "NAME_TAKEN" };
    }

    if (playerCheck.rows[0].total >= MAX_PLAYERS_PER_ROOM) {
      await client.query("ROLLBACK");
      return { status: "ROOM_FULL" };
    }

    // สร้าง Token แบบสุ่มสำหรับผู้เล่น
    const sessionToken = randomBytes(32).toString("hex");

    // แปลง Token เป็น Hash ก่อนบันทึกลง Database
    const sessionTokenHash = createHash("sha256")
      .update(sessionToken)
      .digest("hex");

    // 2. เพิ่มผู้เล่นเข้าห้อง
    const playerResult = await client.query(
      `INSERT INTO room_players (
        room_id,
        player_name,
        connection_status, 
        session_token_hash
      )
      VALUES ($1, $2, 'disconnected', $3)
      RETURNING
        room_player_id,
        room_id,
        player_name,
        connection_status,
        joined_at`,
      [room.room_id, data.playerName, sessionTokenHash],
    );

    await client.query("COMMIT");

    return {
      status: "JOINED",
      player: playerResult.rows[0],
      session_token: sessionToken,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getRoomPlayers(roomCode: string, hostId: string) {
  // 1. ตรวจสอบว่า Teacher เป็นเจ้าของห้อง
  const roomResult = await pool.query(
    `SELECT room_id
     FROM rooms
     WHERE room_code = $1
       AND host_id = $2`,
    [roomCode, hostId],
  );

  if (roomResult.rows.length === 0) {
    return null;
  }

  const roomId = roomResult.rows[0].room_id;

  // 2. ดึงรายชื่อผู้เล่น
  const playersResult = await pool.query(
    `SELECT
        room_player_id,
        room_id,
        player_name,
        connection_status,
        joined_at,
        avatar
     FROM room_players
     WHERE room_id = $1
     ORDER BY joined_at ASC`,
    [roomId],
  );

  return playersResult.rows;
}

export type RoomStatus = "waiting" | "in_progress" | "finished";

export const IDLE_ROOM_MINUTES = 30;

// ปิดห้องที่ยังไม่เริ่มเกมภายในเวลาที่กำหนดหลังสร้าง คืนรหัสห้องที่เพิ่งปิด
// เช็ค status ใน UPDATE เดียว ถ้าครูกดเริ่มพร้อมกันพอดี จะมีฝั่งเดียวที่สำเร็จ
export async function closeIdleRooms(): Promise<string[]> {
  const result = await pool.query(
    `UPDATE rooms
     SET status = 'finished'
     WHERE status = 'waiting'
       AND created_at < NOW() - make_interval(mins => $1)
     RETURNING room_code`,
    [IDLE_ROOM_MINUTES],
  );

  return result.rows.map((row) => row.room_code);
}

// เกมที่เริ่มแล้วแต่ไม่มีความเคลื่อนไหวเกินเวลาที่กำหนด (ครูทิ้งไป)
// เฉพาะ classic และ racing โหมดอื่นมีเวลาจำกัด server จบให้เองอยู่แล้ว
// ความเคลื่อนไหว = เริ่มเกม เปิด/ปิดข้อ ส่งคำตอบ หรือผู้เล่นได้คำถามใหม่ (GREATEST ข้ามค่า NULL)
export async function findAbandonedGames(): Promise<
  { room_id: string; room_code: string }[]
> {
  const result = await pool.query(
    `SELECT r.room_id, r.room_code
     FROM rooms r
     JOIN game_sessions gs
       ON gs.room_id = r.room_id AND gs.status = 'in_progress'
     WHERE r.status = 'in_progress'
       AND r.game_mode IN ('classic', 'racing')
       AND GREATEST(
         gs.started_at,
         (SELECT MAX(GREATEST(sq.started_at, sq.closed_at))
            FROM session_questions sq WHERE sq.session_id = gs.session_id),
         (SELECT MAX(a.answered_at)
            FROM answers a
            JOIN session_questions sq
              ON sq.session_question_id = a.session_question_id
           WHERE sq.session_id = gs.session_id),
         (SELECT MAX(ge.created_at)
            FROM game_events ge WHERE ge.session_id = gs.session_id)
       ) < NOW() - make_interval(mins => $1)`,
    [IDLE_ROOM_MINUTES],
  );

  return result.rows;
}

// ใช้สำหรับจบเกมเท่านั้น — การเริ่มเกมต้องทำผ่าน startGameSession()
export async function updateRoomStatus(
  roomCode: string,
  hostId: string,
  newStatus: Extract<RoomStatus, "finished">,
) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // 1. ตรวจสอบเจ้าของห้องและ Lock ห้อง
    const roomResult = await client.query(
      `SELECT room_id, status, game_mode
       FROM rooms
       WHERE room_code = $1
         AND host_id = $2
       FOR UPDATE`,
      [roomCode, hostId],
    );

    if (roomResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return { status: "ROOM_NOT_FOUND" };
    }

    const currentStatus = roomResult.rows[0].status;
    const roomId = roomResult.rows[0].room_id;

    // 2. ป้องกันการจบเกมซ้ำ และอนุญาตเฉพาะห้องที่กำลังเล่นอยู่
    if (currentStatus === "finished") {
      await client.query("ROLLBACK");
      return { status: "ROOM_ALREADY_FINISHED" };
    }

    if (currentStatus !== "in_progress") {
      await client.query("ROLLBACK");
      return { status: "INVALID_TRANSITION" };
    }

    // 3. ต้องมี Game Session ที่ in_progress อยู่จริง (ล็อกแถวไว้ใน Transaction)
    const activeSessionResult = await client.query(
      `SELECT session_id
       FROM game_sessions
       WHERE room_id = $1
         AND status = 'in_progress'
       FOR UPDATE`,
      [roomId],
    );

    if (activeSessionResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return { status: "NO_ACTIVE_SESSION" };
    }

    // 4. จบ Game Session
    await client.query(
      `UPDATE game_sessions
       SET status = 'finished',
           ended_at = NOW()
       WHERE room_id = $1
         AND status = 'in_progress'`,
      [roomId],
    );

    // บันทึกอันดับสุดท้าย (คะแนนเท่ากันได้อันดับเดียวกัน)
    const sessionId = activeSessionResult.rows[0].session_id;

    // tower_defense: ระลอกที่รอด เลือดฐาน และดาเมจของแต่ละคน ส่งไปกับ leaderboard
    let towerDetails: Awaited<ReturnType<typeof saveTowerRanks>> | undefined;

    if (roomResult.rows[0].game_mode === "racing") {
      await saveRacingRanks(client, sessionId);
    } else if (roomResult.rows[0].game_mode === "tower_defense") {
      towerDetails = await saveTowerRanks(client, sessionId);
    } else {
      await client.query(
        `UPDATE session_players sp
         SET final_rank = ranked.rank
         FROM (
           SELECT
             session_player_id,
             RANK() OVER (ORDER BY total_score DESC) AS rank
           FROM session_players
           WHERE session_id = $1
         ) ranked
         WHERE sp.session_player_id = ranked.session_player_id`,
        [sessionId],
      );
    }

    const leaderboardResult = await client.query(
      `SELECT
         sp.session_player_id,
         rp.room_player_id,
         rp.player_name,
         sp.total_score,
         sp.final_rank AS rank
       FROM session_players sp
       JOIN room_players rp
         ON rp.room_player_id = sp.room_player_id
       WHERE sp.session_id = $1
       ORDER BY sp.final_rank ASC, sp.session_player_id ASC`,
      [sessionId],
    );

    // ผลแพ้ชนะ: อ่านหลัง Lock Session จึงไม่มีคำตอบค้างอยู่
    const boss =
      roomResult.rows[0].game_mode === "coop_boss"
        ? await getBoss(client, sessionId)
        : undefined;

    // 5. จบห้อง
    const result = await client.query(
      `UPDATE rooms
       SET status = $1
       WHERE room_id = $2
         AND status = 'in_progress'
       RETURNING
         room_id,
         room_code,
         game_mode,
         status`,
      [newStatus, roomId],
    );

    await client.query("COMMIT");

    return {
      status: "SUCCESS",
      room: result.rows[0],
      leaderboard: towerDetails
        ? leaderboardResult.rows.map((row) => ({
            ...row,
            ...towerDetails.get(String(row.session_player_id)),
          }))
        : leaderboardResult.rows,
      boss,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function leaveRoom(
  roomCode: string,
  roomPlayerId: string,
  sessionToken: string,
) {
  // เก็บเฉพาะ Hash ใน Database จึงต้อง Hash ก่อนเทียบ (เหมือน join-room ของ Socket)
  const sessionTokenHash = createHash("sha256")
    .update(sessionToken)
    .digest("hex");

  // 1. ตรวจว่าห้องมีอยู่ และ Token เป็นของผู้เล่นคนใดในห้องนี้
  const identityResult = await pool.query(
    `SELECT rp.room_player_id
     FROM rooms r
     LEFT JOIN room_players rp
       ON rp.room_id = r.room_id
      AND rp.session_token_hash = $2
     WHERE r.room_code = $1`,
    [roomCode, sessionTokenHash],
  );

  if (identityResult.rows.length === 0) {
    return { status: "ROOM_NOT_FOUND" };
  }

  const tokenPlayerId = identityResult.rows[0].room_player_id;

  if (tokenPlayerId === null) {
    return { status: "INVALID_TOKEN" };
  }

  // 2. ผู้เล่นสั่ง Leave ได้เฉพาะตัวเอง
  if (String(tokenPlayerId) !== roomPlayerId) {
    return { status: "FORBIDDEN" };
  }

  // 3. ใส่เงื่อนไข Token ซ้ำใน UPDATE เพื่อให้ตรวจและแก้ไขใน Statement เดียว
  const result = await pool.query(
    `UPDATE room_players
     SET connection_status = 'disconnected'
     WHERE room_player_id = $1
       AND session_token_hash = $2
       AND room_id = (
         SELECT room_id
         FROM rooms
         WHERE room_code = $3
       )
     RETURNING room_player_id, room_id, player_name, connection_status`,
    [roomPlayerId, sessionTokenHash, roomCode],
  );

  if (result.rows.length === 0) {
    return { status: "INVALID_TOKEN" };
  }

  return {
    status: "SUCCESS",
    player: result.rows[0],
  };
}

// ครูเตะผู้เล่นออกได้เฉพาะตอนห้องยังรอผู้เล่น (ยังไม่มีข้อมูลเกมผูกกับผู้เล่น)
export async function kickPlayer(
  roomCode: string,
  hostId: string,
  roomPlayerId: string,
) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Lock ห้อง ไม่ให้เริ่มเกมแทรกระหว่างเตะ
    const roomResult = await client.query(
      `SELECT room_id, status
       FROM rooms
       WHERE room_code = $1
         AND host_id = $2
       FOR UPDATE`,
      [roomCode, hostId],
    );

    if (roomResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return { status: "ROOM_NOT_FOUND" as const };
    }

    const room = roomResult.rows[0];

    if (room.status !== "waiting") {
      await client.query("ROLLBACK");
      return { status: "ROOM_NOT_WAITING" as const };
    }

    // ลบออกจากห้อง: Token เดิมใช้ไม่ได้อีก ชื่อและที่ว่างกลับมาให้คนอื่น
    const result = await client.query(
      `DELETE FROM room_players
       WHERE room_player_id = $1
         AND room_id = $2
       RETURNING room_player_id, player_name`,
      [roomPlayerId, room.room_id],
    );

    if (result.rows.length === 0) {
      await client.query("ROLLBACK");
      return { status: "PLAYER_NOT_FOUND" as const };
    }

    const players = await client.query(
      `SELECT room_player_id, player_name, connection_status, avatar
       FROM room_players
       WHERE room_id = $1
       ORDER BY joined_at ASC`,
      [room.room_id],
    );

    await client.query("COMMIT");

    return {
      status: "SUCCESS" as const,
      player: result.rows[0],
      players: players.rows,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

type GetRoomQuestionsResult =
  | {
      status: "ROOM_NOT_FOUND";
    }
  | {
      status: "SUCCESS";
      room: {
        room_id: number;
        set_id: number;
        status: string;
      };
      questions: any[];
    };

export async function getRoomQuestions(
  roomCode: string,
  hostId: string,
): Promise<GetRoomQuestionsResult> {
  // ตรวจสอบว่าห้องนี้เป็นของครูคนที่กำลังเรียก API
  const roomResult = await pool.query(
    `SELECT room_id, set_id, status
     FROM rooms
     WHERE room_code = $1
       AND host_id = $2`,
    [roomCode, hostId],
  );

  if (roomResult.rows.length === 0) {
    return { status: "ROOM_NOT_FOUND" };
  }

  const room = roomResult.rows[0];

  const questionResult = await pool.query(
    `SELECT
       q.question_id,
       q.question_text,
       q.image_url,
       q.time_limit,
       q.points,
       COALESCE(
         json_agg(
           json_build_object(
             'option_id', qo.option_id,
             'option_key', qo.option_key,
             'option_text', qo.option_text
           )
           ORDER BY qo.option_key
         ) FILTER (WHERE qo.option_id IS NOT NULL),
         '[]'::json
       ) AS options
     FROM questions q
     LEFT JOIN question_options qo
       ON qo.question_id = q.question_id
     WHERE q.set_id = $1
     GROUP BY
       q.question_id,
       q.question_text,
       q.image_url,
       q.time_limit,
       q.points
     ORDER BY q.question_id ASC`,
    [room.set_id],
  );

  return {
    status: "SUCCESS",
    room,
    questions: questionResult.rows,
  };
}

function shuffleInPlace<T>(items: T[]) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
}

export async function startGameSession(
  roomCode: string,
  hostId: string,
): Promise<StartGameSessionResult> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // 1. ตรวจสอบห้องและล็อกแถว ป้องกันการเริ่มเกมซ้ำพร้อมกัน
    const roomResult = await client.query(
      `SELECT room_id, set_id, status, game_mode, shuffle_questions
       FROM rooms
       WHERE room_code = $1 AND host_id = $2
       FOR UPDATE`,
      [roomCode, hostId],
    );

    if (roomResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return { status: "ROOM_NOT_FOUND" };
    }

    const room = roomResult.rows[0];

    if (room.status !== "waiting") {
      await client.query("ROLLBACK");
      return { status: "ROOM_NOT_WAITING" };
    }

    // ห้องที่เปิดไว้ก่อนชุดถูกถอดก็เริ่มเกมไม่ได้
    const blockedResult = await client.query(
      `SELECT 1 FROM question_sets WHERE set_id = $1 AND is_blocked`,
      [room.set_id],
    );

    if (blockedResult.rows.length > 0) {
      await client.query("ROLLBACK");
      return { status: "SET_BLOCKED" };
    }

    // 2. ดึงคำถามและตัวเลือกจาก Question Set
    const questionsResult = await client.query(
      `SELECT
         q.question_id,
         q.question_text,
         q.image_url,
         q.time_limit,
         q.points,
         COALESCE(
           jsonb_agg(
             jsonb_build_object(
               'option_key', qo.option_key,
               'option_text', qo.option_text
             )
             ORDER BY qo.option_key
           ) FILTER (WHERE qo.option_id IS NOT NULL),
           '[]'::jsonb
         ) AS options_snapshot,
         MAX(qo.option_key) FILTER (
           WHERE qo.is_correct = TRUE
         ) AS correct_option_key
       FROM questions q
       LEFT JOIN question_options qo
         ON qo.question_id = q.question_id
       WHERE q.set_id = $1
       GROUP BY
         q.question_id,
         q.question_text,
         q.image_url,
         q.time_limit,
         q.points
       ORDER BY q.question_id ASC`,
      [room.set_id],
    );

    if (questionsResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return { status: "NO_QUESTIONS" };
    }

    // ต้องมีเฉลยที่ถูกต้องทุกข้อ
    const invalidQuestion = questionsResult.rows.some(
      (question) => !question.correct_option_key,
    );

    if (invalidQuestion) {
      await client.query("ROLLBACK");
      return { status: "INVALID_QUESTION_DATA" };
    }

    // 3. ดึงผู้เล่นที่ยังเชื่อมต่ออยู่
    const playersResult = await client.query(
      `SELECT room_player_id
       FROM room_players
       WHERE room_id = $1
         AND connection_status = 'connected'
       ORDER BY room_player_id ASC`,
      [room.room_id],
    );

    if (playersResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return { status: "NO_PLAYERS" };
    }

    // 4. คำนวณ session_number
    const numberResult = await client.query(
      `SELECT COALESCE(MAX(session_number), 0) + 1 AS next_number
       FROM game_sessions
       WHERE room_id = $1`,
      [room.room_id],
    );

    const sessionNumber = numberResult.rows[0].next_number;

    // 5. สร้าง Game Session
    const sessionResult = await client.query(
      `INSERT INTO game_sessions
       (room_id, session_number, status, started_at)
       VALUES ($1, $2, 'in_progress', NOW())
       RETURNING session_id, room_id, session_number, status`,
      [room.room_id, sessionNumber],
    );

    const session = sessionResult.rows[0];

    // 6. เพิ่มผู้เล่นลง Session
    for (const player of playersResult.rows) {
      await client.query(
        `INSERT INTO session_players
         (session_id, room_player_id, total_score, joined_at)
         VALUES ($1, $2, 0, NOW())`,
        [session.session_id, player.room_player_id],
      );
    }

    // โหมดที่ครูเปิดคำถามทีละข้อ: สุ่มลำดับครั้งเดียวต่อเกม ทุกคนเห็นข้อเดียวกัน
    // โหมด racing, gold_quest, coop_boss และ tower_defense สุ่มแยกรายคนตอนส่งคำถาม จึงไม่สุ่มตรงนี้
    const selfPaced = [
      "racing",
      "gold_quest",
      "coop_boss",
      "tower_defense",
    ].includes(room.game_mode);

    if (room.shuffle_questions && !selfPaced) {
      shuffleInPlace(questionsResult.rows);
    }

    // 7. Snapshot คำถามและเฉลยลง Session
    for (let i = 0; i < questionsResult.rows.length; i++) {
      const question = questionsResult.rows[i];

      await client.query(
        `INSERT INTO session_questions
         (
           session_id,
           question_order,
           question_text,
           image_url,
           options_snapshot,
           correct_option_key,
           time_limit,
           points
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          session.session_id,
          i + 1,
          question.question_text,
          question.image_url,
          JSON.stringify(question.options_snapshot),
          question.correct_option_key,
          question.time_limit,
          BASE_POINTS,
        ],
      );
    }

    // 8. เปลี่ยนสถานะห้อง
    await client.query(
      `UPDATE rooms
       SET status = 'in_progress'
       WHERE room_id = $1`,
      [room.room_id],
    );

    await client.query("COMMIT");

    return {
      status: "SUCCESS",
      session,
      total_players: playersResult.rows.length,
      total_questions: questionsResult.rows.length,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// ให้ครูดูคำถามของ Session ที่กำลังเล่น เพื่อรู้ session_question_id (ไม่ส่งเฉลย)
export async function getSessionQuestions(roomCode: string, hostId: string) {
  const roomResult = await pool.query(
    `SELECT room_id
     FROM rooms
     WHERE room_code = $1
       AND host_id = $2`,
    [roomCode, hostId],
  );

  if (roomResult.rows.length === 0) {
    return { status: "ROOM_NOT_FOUND" as const };
  }

  const sessionResult = await pool.query(
    `SELECT session_id
     FROM game_sessions
     WHERE room_id = $1
       AND status = 'in_progress'
     ORDER BY session_number DESC
     LIMIT 1`,
    [roomResult.rows[0].room_id],
  );

  if (sessionResult.rows.length === 0) {
    return { status: "NO_ACTIVE_SESSION" as const };
  }

  const sessionId = sessionResult.rows[0].session_id;

  const questionResult = await pool.query(
    `SELECT
       session_question_id,
       question_order,
       question_text,
       image_url,
       options_snapshot AS options,
       points,
       time_limit,
       started_at,
       closed_at
     FROM session_questions
     WHERE session_id = $1
     ORDER BY question_order ASC`,
    [sessionId],
  );

  return {
    status: "SUCCESS" as const,
    session_id: sessionId,
    questions: questionResult.rows,
  };
}

// ครูดูอันดับกลางเกมและเวลาเกมที่เหลือ ใช้ตอน refresh หน้าจอ หลังจากนั้นอัปเดตด้วย score-updated
export async function getLiveStandings(roomCode: string, hostId: string) {
  const sessionResult = await pool.query(
    `SELECT
       gs.session_id,
       r.game_mode,
       CEIL(EXTRACT(EPOCH FROM (
         gs.started_at + (r.game_minutes * INTERVAL '1 minute') - clock_timestamp()
       )) * 1000)::int AS game_remaining_ms
     FROM rooms r
     LEFT JOIN game_sessions gs
       ON gs.room_id = r.room_id
      AND gs.status = 'in_progress'
     WHERE r.room_code = $1
       AND r.host_id = $2`,
    [roomCode, hostId],
  );

  const session = sessionResult.rows[0];

  if (!session) {
    return { status: "ROOM_NOT_FOUND" as const };
  }

  if (session.session_id === null) {
    return { status: "NO_ACTIVE_SESSION" as const };
  }

  const players =
    session.game_mode === "tower_defense"
      ? await getTowerStandings(session.session_id)
      : (
          await pool.query(
            `SELECT rp.room_player_id, rp.player_name, sp.total_score
             FROM session_players sp
             JOIN room_players rp ON rp.room_player_id = sp.room_player_id
             WHERE sp.session_id = $1
             ORDER BY sp.total_score DESC, rp.room_player_id`,
            [session.session_id],
          )
        ).rows;

  return {
    status: "SUCCESS" as const,
    // ใช้กับโหมดที่จับเวลาเกม (gold_quest, coop_boss, tower_defense)
    game_remaining_ms: Math.max(0, session.game_remaining_ms),
    players,
  };
}

export async function getPlayerGameSession(
  roomCode: string,
  roomPlayerId: string,
  sessionToken: string,
) {
  // เก็บเฉพาะ Hash ใน Database จึงต้อง Hash ก่อนเทียบ (เหมือน join-room และ leave)
  const sessionTokenHash = createHash("sha256")
    .update(sessionToken)
    .digest("hex");

  // 1. ตรวจว่าห้องมีอยู่ และ Token เป็นของผู้เล่นคนใดในห้องนี้
  const identityResult = await pool.query(
    `SELECT rp.room_player_id
     FROM rooms r
     LEFT JOIN room_players rp
       ON rp.room_id = r.room_id
      AND rp.session_token_hash = $2
     WHERE r.room_code = $1`,
    [roomCode, sessionTokenHash],
  );

  if (identityResult.rows.length === 0) {
    return { status: "ROOM_NOT_FOUND" };
  }

  const tokenPlayerId = identityResult.rows[0].room_player_id;

  if (tokenPlayerId === null) {
    return { status: "INVALID_TOKEN" };
  }

  // 2. ผู้เล่นดูข้อมูลได้เฉพาะของตัวเอง
  if (String(tokenPlayerId) !== roomPlayerId) {
    return { status: "FORBIDDEN" };
  }

  // 3. ดึง Session ล่าสุดของผู้เล่น
  const result = await pool.query(
    `SELECT
       gs.session_id,
       gs.room_id,
       gs.session_number,
       gs.status AS session_status,
       gs.started_at,
       gs.ended_at,
       sp.session_player_id,
       sp.total_score,
       sp.final_rank,
       rp.player_name,
       (
         SELECT COUNT(*)
         FROM session_questions sq
         WHERE sq.session_id = gs.session_id
       ) AS total_questions
     FROM rooms r
     JOIN game_sessions gs
       ON gs.room_id = r.room_id
     JOIN session_players sp
       ON sp.session_id = gs.session_id
     JOIN room_players rp
       ON rp.room_player_id = sp.room_player_id
     WHERE r.room_code = $1
       AND rp.room_player_id = $2
     ORDER BY gs.session_number DESC
     LIMIT 1`,
    [roomCode, roomPlayerId],
  );

  if (result.rows.length === 0) {
    return { status: "SESSION_NOT_FOUND" };
  }

  return {
    status: "SUCCESS",
    session: result.rows[0],
  };
}
