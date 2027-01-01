import dotenv from "dotenv";
dotenv.config();

import { createServer } from "http";
import { Server } from "socket.io";
import app from "./app";
import { pool } from "./config/database";
import { createHash } from "crypto";
import {
  startSessionQuestion,
  submitAnswer,
  getQuestionResult,
  closeQuestion,
} from "./games/mode-classic";
import { resumePlayerInGame } from "./services/session-question.service";
import {
  closeIdleRooms,
  findAbandonedGames,
  IDLE_ROOM_MINUTES,
  updateRoomStatus,
} from "./services/room.service";
import { handleRacingAnswer, handleRacingNext } from "./games/mode-racing";
import {
  findExpiredGoldGames,
  handleGoldAnswer,
  registerGoldQuestHandlers,
} from "./games/mode-gold-quest";
import {
  findEndedCoopGames,
  handleCoopAnswer,
  registerCoopBossHandlers,
} from "./games/mode-coop-boss";
import {
  findEndedTowerGames,
  handleTowerAnswer,
  registerTowerDefenseHandlers,
} from "./games/mode-tower-defense";
import jwt, { JwtPayload } from "jsonwebtoken";
import { corsOrigin } from "./config/security";
import { getAccountAccess } from "./auth/account.service";
import { seedSuperAdmin } from "./admin/seed-admin";
import { AVATARS } from "./games/avatars";

const PORT = process.env.PORT || 5000;

// สร้าง HTTP Server จาก Express
const httpServer = createServer(app);

// สร้าง Socket.IO Server
const io = new Server(httpServer, {
  cors: {
    origin: corsOrigin,
    methods: ["GET", "POST", "PATCH"],
  },
});

// ให้ Controller ของ REST ส่ง Event ได้ผ่าน req.app.get("io")
app.set("io", io);

io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth?.token;

    // ไม่มี JWT ก็อนุญาตให้เชื่อมต่อได้
    // สำหรับ Player จะตรวจ sessionToken ตอน join-room
    if (!token) {
      return next();
    }

    const secret = process.env.JWT_SECRET;

    if (!secret) {
      return next(new Error("Server configuration error"));
    }

    if (typeof token !== "string") {
      return next(new Error("Invalid token"));
    }

    const decoded = jwt.verify(token, secret) as JwtPayload;

    if (
      typeof decoded !== "object" ||
      decoded === null ||
      (typeof decoded.userId !== "string" && typeof decoded.userId !== "number")
    ) {
      return next(new Error("Invalid token payload"));
    }

    // บัญชีที่ถูกระงับเชื่อมต่อในฐานะครูไม่ได้
    const account = await getAccountAccess(String(decoded.userId));

    if (!account?.is_active) {
      return next(new Error("Account is suspended"));
    }

    // เก็บ User ID ของครู (บัญชีนักเรียนเป็นได้แค่ผู้เล่น)
    if (account.role !== "student") {
      socket.data.userId = String(decoded.userId);
    }

    next();
  } catch {
    next(new Error("Invalid or expired token"));
  }
});
// ผู้เล่นที่เคยต่อ Socket แล้วตั้งแต่เปิด Server (ใช้แยกเข้าครั้งแรกกับต่อใหม่)
const seenPlayers = new Set<string>();

// เปลี่ยนสถานะของผู้เล่นคนเดียวกันทีละงาน เพื่อไม่ให้ join กับ disconnect เขียนทับกัน
const playerQueues = new Map<string, Promise<unknown>>();

function withPlayerLock(playerId: string, task: () => Promise<void>) {
  const previous = playerQueues.get(playerId) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(task);
  playerQueues.set(playerId, next);

  const cleanup = () => {
    if (playerQueues.get(playerId) === next) {
      playerQueues.delete(playerId);
    }
  };
  next.then(cleanup, cleanup);

  return next;
}

// จบเกมอัตโนมัติ (racing เมื่อทุกคนตอบครบ, gold_quest เมื่อหมดเวลา, coop_boss เมื่อบอสตายหรือหมดเวลา,
// tower_defense เมื่อทุกคนเล่นจบหรือหมดเวลา)
async function finishGame(roomId: string, roomCode: string) {
  const room = await pool.query(
    `SELECT host_id FROM rooms WHERE room_id = $1`,
    [roomId],
  );

  const result = await updateRoomStatus(
    roomCode,
    String(room.rows[0]?.host_id),
    "finished",
  );

  // ครูหรือคำขออื่นจบเกมไปก่อนแล้ว ไม่ต้องแจ้งซ้ำ
  if (result.status !== "SUCCESS") {
    return;
  }

  io.to(`room:${roomCode}`).emit("game-finished", {
    room_code: roomCode,
    leaderboard: result.leaderboard,
    boss: result.boss,
  });
}

// จบข้อ (classic): ครูได้อันดับทุกคน นักเรียนได้คะแนนและอันดับของตัวเอง กับเฉลยถ้าครูเปิดไว้
async function announceQuestionEnded(
  io: Server,
  roomCode: string,
  summary: NonNullable<Awaited<ReturnType<typeof getQuestionResult>>>,
) {
  io.to(`host:${roomCode}`).emit("question-ended", summary);

  const { leaderboard, show_answer, correct_option_key, ...shared } = summary;
  const result = show_answer ? { ...shared, correct_option_key } : shared;
  const rows = new Map(
    leaderboard.map((row) => [String(row.room_player_id), row]),
  );

  for (const player of await io.in(`room:${roomCode}`).fetchSockets()) {
    const id = player.data.roomPlayerId;
    if (id) player.emit("question-ended", { ...result, me: rows.get(String(id)) });
  }
}

// ปิดข้อแล้วแจ้งผล ถ้ามีคนปิดไปก่อนแล้วไม่ทำอะไร
async function endQuestion(
  roomCode: string,
  sessionQuestionId: number,
  onlyIfAllAnswered: boolean,
) {
  try {
    if (!(await closeQuestion(sessionQuestionId, onlyIfAllAnswered))) return;

    const summary = await getQuestionResult(sessionQuestionId);
    if (summary) await announceQuestionEnded(io, roomCode, summary);
  } catch (error) {
    console.error("End question error:", error);
  }
}

// ตรวจจาก Database ทุกวินาที เวลาเกมจึงยังถูกต้องแม้ Server restart ระหว่างเกม
let checkingTimedGames = false;

async function finishEndedTimedGames() {
  if (checkingTimedGames) return;
  checkingTimedGames = true;

  try {
    const rooms = [
      ...(await findExpiredGoldGames()),
      ...(await findEndedCoopGames()),
      ...(await findEndedTowerGames()),
    ];

    for (const room of rooms) {
      await finishGame(room.room_id, room.room_code);
    }
  } catch (error) {
    console.error("Finish timed game error:", error);
  } finally {
    checkingTimedGames = false;
  }
}

async function closeAbandonedRooms() {
  try {
    for (const roomCode of await closeIdleRooms()) {
      io.to(`room:${roomCode}`).emit("room-closed", {
        room_code: roomCode,
        reason: "idle",
      });
      console.log(
        `Room ${roomCode} closed: not started within ${IDLE_ROOM_MINUTES} minutes`,
      );
    }

    // จบแบบเดียวกับที่ครูกดจบ คะแนนจึงถูกบันทึกและขึ้นในประวัติ
    for (const room of await findAbandonedGames()) {
      await finishGame(room.room_id, room.room_code);
      console.log(
        `Game ${room.room_code} finished: no activity for ${IDLE_ROOM_MINUTES} minutes`,
      );
    }
  } catch (error) {
    console.error("Close idle rooms error:", error);
  }
}

// เมื่อมี Client เชื่อมต่อ
io.on("connection", (socket) => {
  console.log("Client connected:", socket.id);

  // ผู้เล่นขอเข้าห้องผ่าน Socket.IO
  socket.on("join-room", async (data) => {
    try {
      const { roomCode, roomPlayerId, sessionToken } = data ?? {};

      // ตรวจสอบข้อมูลเบื้องต้น
      if (
        typeof roomCode !== "string" ||
        !/^[A-Z0-9]{8}$/.test(roomCode) ||
        (typeof roomPlayerId !== "string" && typeof roomPlayerId !== "number")
      ) {
        socket.emit("join-room-error", {
          message: "Invalid room information",
        });
        return;
      }

      if (!/^[1-9]\d*$/.test(String(roomPlayerId))) {
        socket.emit("join-room-error", {
          message: "Invalid Player ID",
        });
        return;
      }

      if (
        typeof sessionToken !== "string" ||
        !/^[a-f0-9]{64}$/i.test(sessionToken)
      ) {
        socket.emit("join-room-error", {
          message: "Invalid session token",
        });
        return;
      }

      const sessionTokenHash = createHash("sha256")
        .update(sessionToken)
        .digest("hex");

      // ตรวจสอบว่าผู้เล่นอยู่ในห้องจริงและยัง Connected
      const result = await pool.query(
        `SELECT
     rp.room_player_id,
     rp.player_name,
     rp.room_id,
     r.room_code,
     r.status,
     r.game_mode,
     rp.connection_status
   FROM room_players rp
   JOIN rooms r ON r.room_id = rp.room_id
   WHERE r.room_code = $1
     AND rp.room_player_id = $2
     AND rp.session_token_hash = $3`,
        [roomCode, String(roomPlayerId), sessionTokenHash],
      );
      if (result.rows.length === 0) {
        socket.emit("join-room-error", {
          message: "Player not found or disconnected",
        });
        return;
      }

      const player = result.rows[0];
      // ตรวจสอบสถานะก่อนเปลี่ยนกลับเป็น connected
      const wasDisconnected = player.connection_status === "disconnected";
      // ยังไม่อนุญาตให้เข้าห้องที่จบเกมแล้ว
      if (player.status === "finished") {
        socket.emit("join-room-error", {
          message: "This room has already finished",
        });
        return;
      }
      // หลุดไปแล้วระหว่างตรวจสอบ ไม่ต้องเปลี่ยนสถานะ
      if (!socket.connected) {
        return;
      }

      // แยก Socket Room ตาม Room Code
      const socketRoom = `room:${roomCode}`;

      // ตั้งข้อมูลก่อนอัปเดต ถ้าหลุดกลางทาง disconnecting จะรู้ว่าเป็นใครและต่อคิวแก้ให้
      socket.data.roomPlayerId = String(player.room_player_id);
      socket.data.roomId = String(player.room_id);
      socket.data.roomCode = roomCode;
      socket.data.sessionTokenHash = sessionTokenHash;
      socket.data.gameMode = player.game_mode;
      socket.data.playerName = player.player_name;

      await withPlayerLock(socket.data.roomPlayerId, async () => {
        // อัปเดตสถานะผู้เล่น
        const updated = await pool.query(
          `UPDATE room_players
          SET connection_status = 'connected'
          WHERE room_player_id = $1
            AND room_id = $2`,
          [player.room_player_id, player.room_id],
        );

        if (updated.rowCount === 0) {
          socket.data.roomPlayerId = undefined;
          return;
        }

        if (socket.connected) {
          await socket.join(socketRoom);
        }
      });

      if (!socket.connected) {
        return;
      }

      if (!socket.data.roomPlayerId) {
        socket.emit("join-room-error", {
          message: "Player not found or disconnected",
        });
        return;
      }
      // ดึงรายชื่อผู้เล่นปัจจุบัน
      const playersResult = await pool.query(
        `SELECT
           room_player_id,
           player_name,
           connection_status,
           avatar
         FROM room_players
         WHERE room_id = $1
         ORDER BY joined_at ASC`,
        [player.room_id],
      );

      // Broadcast รายชื่อผู้เล่นล่าสุดให้ทุกคนในห้อง
      io.to(socketRoom).emit("player-list-updated", {
        players: playersResult.rows,
      });

      // ต่อเข้ามาระหว่างเกม: เพิ่มเข้าเกมให้เสร็จก่อนส่ง room-joined
      // ไม่อย่างนั้นผู้เล่นที่ขอคำถามทันทีจะได้ NO_ACTIVE_GAME
      const resumed = await resumePlayerInGame(
        socket.data.roomId,
        socket.data.roomPlayerId,
      );

      // ส่งข้อมูลกลับไปยังผู้เล่นที่เพิ่งเข้ามา
      socket.emit("room-joined", {
        message: "Joined room successfully",
        room_code: roomCode,
        player,
        players: playersResult.rows,
      });

      // แจ้งผู้เล่นคนอื่นในห้องเดียวกัน
      const isReconnect =
        wasDisconnected && seenPlayers.has(socket.data.roomPlayerId);
      seenPlayers.add(socket.data.roomPlayerId);

      if (isReconnect) {
        socket.to(socketRoom).emit("player-reconnected", {
          room_player_id: player.room_player_id,
          player_name: player.player_name,
        });
      } else {
        socket.to(socketRoom).emit("player-joined", {
          room_player_id: player.room_player_id,
          player_name: player.player_name,
        });
      }

      // ส่งคำถามที่ยังเปิดอยู่ให้เฉพาะคนนี้
      if (resumed?.openQuestion) {
        socket.emit("question-started", resumed.openQuestion);
      }

      console.log(`${player.player_name} joined Socket Room: ${roomCode}`);
    } catch (error) {
      console.error("Socket join-room error:", error);

      socket.emit("join-room-error", {
        message: "Internal server error",
      });
    }
  });

  socket.on("host-join-room", async (data) => {
    try {
      const { roomCode } = data ?? {};
      const userId = socket.data.userId;

      if (!userId) {
        socket.emit("host-join-room-error", {
          message: "Teacher authentication required",
        });
        return;
      }

      if (typeof roomCode !== "string" || !roomCode.trim()) {
        socket.emit("host-join-room-error", {
          message: "Invalid room code",
        });
        return;
      }

      const result = await pool.query(
        `SELECT room_id, room_code, host_id, status,
         (EXTRACT(EPOCH FROM (
           created_at + make_interval(mins => $3) - NOW()
         )) * 1000)::int AS closes_in_ms
       FROM rooms
       WHERE room_code = $1
         AND host_id = $2`,
        [roomCode.trim(), userId, IDLE_ROOM_MINUTES],
      );

      if (result.rows.length === 0) {
        socket.emit("host-join-room-error", {
          message: "Room not found or access denied",
        });
        return;
      }

      const room = result.rows[0];

      socket.join(`room:${room.room_code}`);
      // ห้องย่อยเฉพาะครู สำหรับข้อความที่ผู้เล่นไม่ต้องรับ
      socket.join(`host:${room.room_code}`);

      socket.data.roomId = room.room_id;
      socket.data.roomCode = room.room_code;

      socket.emit("host-room-joined", {
        roomId: room.room_id,
        roomCode: room.room_code,
        status: room.status,
        // เวลาที่เหลือก่อนห้องรอถูกปิดอัตโนมัติ จอครูใช้ตั้งเวลาเตือน
        closesInMs: room.status === "waiting" ? room.closes_in_ms : null,
      });

      console.log(`Teacher ${userId} joined room ${room.room_code}`);
    } catch (error) {
      console.error("Host join room error:", error);

      socket.emit("host-join-room-error", {
        message: "Internal server error",
      });
    }
  });

  socket.on("start-question", async (data) => {
    try {
      const { sessionQuestionId } = data ?? {};

      if (!Number.isSafeInteger(sessionQuestionId) || sessionQuestionId <= 0) {
        socket.emit("start-question-error", {
          message: "Invalid session question ID",
        });
        return;
      }

      // ตรวจสอบว่า Socket นี้เข้าห้องแล้ว
      if (!socket.data.roomId || !socket.data.roomCode) {
        socket.emit("start-question-error", {
          message: "You are not in a room",
        });
        return;
      }

      // ตรวจสอบว่า Teacher มี JWT Authentication
      if (!socket.data.userId) {
        socket.emit("start-question-error", {
          message: "Teacher authentication required",
        });
        return;
      }

      // ตรวจสอบว่าเป็นเจ้าของห้อง และคำถามอยู่ในห้องนี้จริง
      const permissionResult = await pool.query(
        `SELECT r.game_mode
   FROM rooms r
   JOIN game_sessions gs
     ON gs.room_id = r.room_id
   JOIN session_questions sq
     ON sq.session_id = gs.session_id
   WHERE r.room_id = $1
     AND r.room_code = $2
     AND r.host_id = $3
     AND gs.status = 'in_progress'
     AND sq.session_question_id = $4
   LIMIT 1`,
        [
          socket.data.roomId,
          socket.data.roomCode,
          socket.data.userId,
          sessionQuestionId,
        ],
      );

      if (permissionResult.rows.length === 0) {
        socket.emit("start-question-error", {
          message: "Not authorized to start this question",
        });
        return;
      }

      // racing, gold_quest, coop_boss และ tower_defense ผู้เล่นเดินเกมเอง ครูไม่ต้องเปิดคำถาม
      const mode = permissionResult.rows[0].game_mode;

      const selfPacedNames: Record<string, string> = {
        racing: "Racing",
        gold_quest: "Gold quest",
        coop_boss: "Coop boss",
        tower_defense: "Tower defense",
      };

      if (selfPacedNames[mode]) {
        socket.emit("start-question-error", {
          message: `${selfPacedNames[mode]} mode does not use start-question`,
        });
        return;
      }

      // ตรวจสอบว่าเป็นครูเจ้าของห้องหรือไม่
      const hostResult = await pool.query(
        `SELECT host_id
   FROM rooms
   WHERE room_id = $1`,
        [socket.data.roomId],
      );

      if (hostResult.rows.length === 0) {
        socket.emit("start-question-error", {
          message: "Room not found",
        });
        return;
      }

      if (String(hostResult.rows[0].host_id) !== String(socket.data.userId)) {
        socket.emit("start-question-error", {
          message: "Only the room host can start questions",
        });
        return;
      }

      const result = await startSessionQuestion(sessionQuestionId);

      if (result.status !== "SUCCESS") {
        socket.emit("start-question-error", {
          message: result.status,
        });
        return;
      }

      // แจ้งทุกคนในห้องว่าคำถามเริ่มแล้ว
      const roomCode: string = socket.data.roomCode;
      const questionRoom = `room:${roomCode}`;
      io.to(questionRoom).emit("question-started", result.question);

      // ปิดคำถามเมื่อหมดเวลา (เผื่อ 500ms ให้คำตอบที่ส่งทันเวลาบันทึกเสร็จ)
      setTimeout(
        () => endQuestion(roomCode, sessionQuestionId, false),
        result.question!.time_limit * 1000 + 500,
      );

      console.log(
        `Question ${sessionQuestionId} started in room ${socket.data.roomCode}`,
      );
    } catch (error) {
      console.error("Start question error:", error);

      socket.emit("start-question-error", {
        message: "Internal server error",
      });
    }
  });

  // ผู้เล่นส่งคำตอบ
  socket.on("submit-answer", async (data) => {
    try {
      const roomPlayerId = socket.data.roomPlayerId;
      const roomId = socket.data.roomId;

      // 1. ตรวจสอบว่า Socket ผ่านการ Join ห้องแล้ว
      if (!roomPlayerId || !roomId) {
        socket.emit("answer-error", {
          message: "You must join a room first",
        });
        return;
      }

      // 2. ตรวจสอบข้อมูลที่ได้รับ
      const sessionQuestionId = Number(data?.sessionQuestionId);
      const selectedOptionKey = data?.selectedOptionKey;

      if (
        !Number.isSafeInteger(sessionQuestionId) ||
        sessionQuestionId <= 0 ||
        typeof selectedOptionKey !== "string" ||
        !/^[A-D]$/.test(selectedOptionKey)
      ) {
        socket.emit("answer-error", {
          message: "Invalid answer information",
        });
        return;
      }

      if (socket.data.gameMode === "racing") {
        await handleRacingAnswer(
          io,
          socket,
          { sessionQuestionId, selectedOptionKey },
          () => finishGame(roomId, socket.data.roomCode),
        );
        return;
      }

      if (socket.data.gameMode === "gold_quest") {
        await handleGoldAnswer(socket, {
          sessionQuestionId,
          selectedOptionKey,
        });
        return;
      }

      if (socket.data.gameMode === "coop_boss") {
        await handleCoopAnswer(
          io,
          socket,
          { sessionQuestionId, selectedOptionKey },
          () => finishGame(roomId, socket.data.roomCode),
        );
        return;
      }

      if (socket.data.gameMode === "tower_defense") {
        await handleTowerAnswer(socket, {
          sessionQuestionId,
          selectedOptionKey,
        });
        return;
      }

      // 3. ค้นหา Session Player จากผู้เล่นที่ Join Socket อยู่จริง
      const playerResult = await pool.query(
        `SELECT
           sp.session_player_id,
           sp.session_id,
           rp.player_name
         FROM session_players sp
         JOIN room_players rp
           ON rp.room_player_id = sp.room_player_id
         JOIN game_sessions gs
           ON gs.session_id = sp.session_id
         WHERE rp.room_player_id = $1
           AND gs.room_id = $2
           AND gs.status = 'in_progress'
         ORDER BY gs.session_number DESC
         LIMIT 1`,
        [roomPlayerId, roomId],
      );

      if (playerResult.rows.length === 0) {
        socket.emit("answer-error", {
          message: "Player is not in an active game session",
        });
        return;
      }

      const player = playerResult.rows[0];

      // 4. เรียกใช้ Answer Service
      const result = await submitAnswer({
        sessionQuestionId,
        sessionPlayerId: Number(player.session_player_id),
        selectedOptionKey,
      });

      // 5. ตรวจสอบผลลัพธ์
      if (result.status !== "ANSWER_SUBMITTED") {
        socket.emit("answer-error", {
          message: result.status,
        });
        return;
      }

      // 6. ดึงคะแนนล่าสุด
      const scoreResult = await pool.query(
        `SELECT total_score
         FROM session_players
         WHERE session_player_id = $1`,
        [player.session_player_id],
      );

      const totalScore = scoreResult.rows[0].total_score;

      // 7. ส่งผลคำตอบกลับไปยังผู้เล่นที่ตอบ
      socket.emit("answer-result", {
        isCorrect: result.isCorrect,
        scoreEarned: result.scoreEarned,
        totalScore,
      });

      // 8. ส่งคะแนนล่าสุดให้ครู (นักเรียนเห็นอันดับทุกคนตอนจบเกมเท่านั้น)
      io.to(`host:${socket.data.roomCode}`).emit("score-updated", {
        sessionPlayerId: player.session_player_id,
        room_player_id: roomPlayerId, // ใช้จับคู่กับรายชื่อผู้เล่น
        playerName: player.player_name,
        totalScore,
      });

      // ตอบครบทุกคนแล้ว ไม่ต้องรอหมดเวลา
      await endQuestion(socket.data.roomCode, sessionQuestionId, true);

      console.log(
        `${player.player_name} submitted an answer: ${selectedOptionKey}`,
      );
    } catch (error) {
      console.error("Submit Answer Error:", error);

      socket.emit("answer-error", {
        message: "Internal server error",
      });
    }
  });

  // ผู้เล่นเลือกตัวละครในห้องรอ เริ่มเกมแล้วเปลี่ยนไม่ได้
  socket.on("set-avatar", async (data) => {
    try {
      const { roomPlayerId, roomId, roomCode } = socket.data;
      const avatar = data?.avatar;
      if (!roomPlayerId || !roomId || !AVATARS.includes(avatar)) return;

      // เข้าคิวของผู้เล่นคนนี้ กดเปลี่ยนรัวๆ ทุกจอจะได้ตัวสุดท้ายตรงกัน
      await withPlayerLock(roomPlayerId, async () => {
        const updated = await pool.query(
          `UPDATE room_players rp
           SET avatar = $1
           FROM rooms r
           WHERE r.room_id = rp.room_id
             AND rp.room_player_id = $2
             AND rp.room_id = $3
             AND r.status = 'waiting'`,
          [avatar, roomPlayerId, roomId],
        );
        // ส่งเฉพาะคนที่เปลี่ยน ไม่ต้องส่งรายชื่อทั้งห้อง
        if (updated.rowCount) {
          io.to(`room:${roomCode}`).emit("player-avatar", {
            room_player_id: roomPlayerId,
            avatar,
          });
        }
      });
    } catch (error) {
      console.error("Set avatar error:", error);
    }
  });

  registerGoldQuestHandlers(io, socket);
  registerCoopBossHandlers(io, socket);
  registerTowerDefenseHandlers(io, socket, finishGame);

  // โหมด racing: ผู้เล่นขอคำถามของตัวเอง
  socket.on("racing-next", async () => {
    try {
      const { roomPlayerId, roomId, roomCode, gameMode } = socket.data;

      if (!roomPlayerId || !roomId || gameMode !== "racing") {
        socket.emit("answer-error", {
          message: "You must join a racing room first",
        });
        return;
      }

      await handleRacingNext(io, socket, () => finishGame(roomId, roomCode));
    } catch (error) {
      console.error("Racing next error:", error);

      socket.emit("answer-error", {
        message: "Internal server error",
      });
    }
  });

  socket.on("disconnecting", async () => {
    try {
      const roomPlayerId = socket.data.roomPlayerId;
      const roomId = socket.data.roomId;
      const roomCode = socket.data.roomCode;

      // ถ้า Socket นี้ไม่ได้ Join ห้องไว้ ก็ไม่ต้องทำอะไร
      if (!roomPlayerId || !roomId || !roomCode) {
        return;
      }

      await withPlayerLock(roomPlayerId, async () => {
        const socketRoom = `room:${roomCode}`;

        // ตรวจสอบว่ายังมี Socket อื่นของผู้เล่นคนเดียวกันอยู่หรือไม่
        const connectedSockets = await io.in(socketRoom).fetchSockets();

        const otherSockets = connectedSockets.filter(
          (client) =>
            client.id !== socket.id &&
            String(client.data.roomPlayerId) === String(roomPlayerId),
        );

        // ถ้ายังมีแท็บอื่นเชื่อมต่ออยู่ ไม่เปลี่ยนสถานะ
        if (otherSockets.length > 0) {
          console.log(
            `Player ${roomPlayerId} still has another active connection`,
          );
          return;
        }

        // ไม่มี Socket อื่นแล้ว จึงเปลี่ยนสถานะเป็น disconnected
        await pool.query(
          `UPDATE room_players
         SET connection_status = 'disconnected'
         WHERE room_player_id = $1
           AND room_id = $2`,
          [roomPlayerId, roomId],
        );

        // ดึงรายชื่อผู้เล่นล่าสุด
        const playersResult = await pool.query(
          `SELECT
           room_player_id,
           player_name,
           connection_status,
           avatar
         FROM room_players
         WHERE room_id = $1
         ORDER BY joined_at ASC`,
          [roomId],
        );

        // แจ้งผู้เล่นคนอื่นว่ามีคน Disconnect
        io.to(socketRoom).emit("player-disconnected", {
          room_player_id: roomPlayerId,
        });

        // ส่งรายชื่อผู้เล่นล่าสุดให้ทุกคน
        io.to(socketRoom).emit("player-list-updated", {
          players: playersResult.rows,
        });

        console.log(`Player ${roomPlayerId} disconnected from room ${roomCode}`);
      });
    } catch (error) {
      console.error("Socket disconnect error:", error);
    }
  });
});

async function startServer() {
  try {
    await pool.query("SELECT NOW()");

    console.log("PostgreSQL connected successfully!");

    try {
      await seedSuperAdmin();
    } catch (error) {
      console.error("Create super admin error:", error);
    }

    // ใช้ httpServer.listen แทน app.listen
    httpServer.listen(PORT, async () => {
      // ยังไม่มี Socket ใดต่ออยู่ จึงล้างสถานะที่ค้างจากรอบก่อน
      // (ทำหลัง listen สำเร็จ เพื่อไม่ให้ Server ตัวที่สองซึ่งเปิดพอร์ตไม่ได้ไปแก้ข้อมูล)
      try {
        await pool.query(
          `UPDATE room_players
           SET connection_status = 'disconnected'
           WHERE connection_status = 'connected'`,
        );
      } catch (error) {
        console.error("Reset connection status error:", error);
      }

      setInterval(finishEndedTimedGames, 1000);
      // ห้องค้างไม่ต้องตรวจถี่ และตรวจทันทีหนึ่งครั้งเผื่อ Server ปิดไปนาน
      void closeAbandonedRooms();
      setInterval(closeAbandonedRooms, 60_000);

      console.log(`🚀 PlayLearn API running on http://localhost:${PORT}`);
      console.log("🔌 Socket.IO server is ready!");
    });
  } catch (error) {
    console.error("Failed to connect to PostgreSQL:", error);
    process.exit(1);
  }
}

startServer();
