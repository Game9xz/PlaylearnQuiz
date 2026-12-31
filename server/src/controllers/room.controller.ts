import { Response } from "express";
import { z } from "zod";
import { AuthRequest } from "../middlewares/auth.middleware";
import {
  createRoom,
  getRoomDetails,
  joinRoom,
  type JoinRoomInput,
  getRoomPlayers,
  updateRoomStatus,
} from "../services/room.service";
import {
  leaveRoom,
  getRoomQuestions,
  startGameSession,
  getPlayerGameSession,
  getSessionQuestions,
  getLiveStandings,
  kickPlayer,
} from "../services/room.service";

// Validation Schema
const createRoomSchema = z.object({
  set_id: z.coerce.string().regex(/^[1-9]\d*$/, "Invalid Question Set ID"),

  game_mode: z.enum([
    "classic",
    "racing",
    "gold_quest",
    "coop_boss",
    "tower_defense",
  ]),

  // สุ่มลำดับข้อหรือไม่ (ใช้ได้ทุกโหมด)
  shuffle_questions: z.boolean().default(false),

  // เวลาเกม (นาที) ใช้กับโหมด gold_quest, coop_boss และ tower_defense
  game_minutes: z.number().int().min(1).max(30).default(7),

  // ตอบผิดแล้วเฉลยข้อที่ถูก
  show_answer: z.boolean().default(true),

  // classic: เว้นกี่วินาทีแล้วไปข้อถัดไปเอง (null = ครูกดเอง)
  auto_next_seconds: z
    .union([z.literal(3), z.literal(5), z.literal(7), z.literal(10)])
    .nullable()
    .default(null),
});

const joinRoomSchema = z.object({
  room_code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{8}$/, "Invalid room code"),
  player_name: z.string().trim().min(1).max(30),
});

const updateRoomStatusSchema = z.object({
  status: z.enum(["finished"]),
});

export async function createRoomController(req: AuthRequest, res: Response) {
  try {
    // 1. ตรวจสอบ Token
    const hostId = req.user?.userId;

    if (!hostId) {
      return res.status(401).json({
        message: "Unauthorized",
      });
    }

    // 2. Validate Request Body
    const validation = createRoomSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        message: "Validation failed",
        errors: validation.error.flatten(),
      });
    }

    // 3. เรียกใช้ Service
    const result = await createRoom({
      hostId,
      setId: validation.data.set_id,
      gameMode: validation.data.game_mode,
      shuffleQuestions: validation.data.shuffle_questions,
      gameMinutes: validation.data.game_minutes,
      showAnswer: validation.data.show_answer,
      autoNextSeconds:
        validation.data.game_mode === "classic"
          ? validation.data.auto_next_seconds
          : null,
    });

    // 4. ตรวจสอบ Question Set
    if (result.status === "SET_BLOCKED") {
      return res.status(403).json({
        message: "This question set was blocked by an admin",
      });
    }

    if (result.status === "SET_NOT_FOUND") {
      return res.status(404).json({
        message: "Question set not found or access denied",
      });
    }

    // 5. ส่งผลลัพธ์กลับ
    return res.status(201).json({
      message: "Room created successfully",
      room: result.room,
    });
  } catch (error) {
    console.error("Create Room Error:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
}

export async function getRoomDetailsController(
  req: AuthRequest,
  res: Response,
) {
  try {
    const { roomCode } = req.params;

    if (typeof roomCode !== "string" || !/^[A-Z0-9]{8}$/.test(roomCode)) {
      return res.status(400).json({
        message: "Invalid room code",
      });
    }

    const hostId = req.user?.userId;

    if (!hostId) {
      return res.status(401).json({
        message: "Unauthorized",
      });
    }

    const room = await getRoomDetails(roomCode, hostId);

    if (!room) {
      return res.status(404).json({
        message: "Room not found",
      });
    }

    return res.status(200).json({
      message: "Room retrieved successfully",
      room,
    });
  } catch (error) {
    console.error("Get Room Details Error:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
}

export async function joinRoomController(req: AuthRequest, res: Response) {
  try {
    const validation = joinRoomSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        message: "Validation failed",
        errors: validation.error.flatten(),
      });
    }

    const data: JoinRoomInput = {
      roomCode: validation.data.room_code,
      playerName: validation.data.player_name,
    };

    const result = await joinRoom(data);

    if (result.status === "ROOM_NOT_FOUND") {
      return res.status(404).json({
        message: "Room not found",
      });
    }

    if (result.status === "ROOM_NOT_JOINABLE") {
      return res.status(409).json({
        message: "Room is not accepting players",
      });
    }

    if (result.status === "NAME_TAKEN") {
      return res.status(409).json({
        message: "Player name is already taken in this room",
      });
    }

    if (result.status === "ROOM_FULL") {
      return res.status(409).json({
        message: "Room is full",
      });
    }

    return res.status(201).json({
      message: "Joined room successfully",
      player: result.player,
      session_token: result.session_token,
    });
  } catch (error) {
    console.error("Join Room Error:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
}

export async function getRoomPlayersController(
  req: AuthRequest,
  res: Response,
) {
  try {
    const { roomCode } = req.params;

    if (typeof roomCode !== "string" || !/^[A-Z0-9]{8}$/.test(roomCode)) {
      return res.status(400).json({
        message: "Invalid room code",
      });
    }

    const hostId = req.user?.userId;

    if (!hostId) {
      return res.status(401).json({
        message: "Unauthorized",
      });
    }

    const players = await getRoomPlayers(roomCode, hostId);

    if (players === null) {
      return res.status(404).json({
        message: "Room not found",
      });
    }

    return res.status(200).json({
      message: "Room players retrieved successfully",
      total: players.length,
      players,
    });
  } catch (error) {
    console.error("Get Room Players Error:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
}

export async function updateRoomStatusController(
  req: AuthRequest,
  res: Response,
) {
  try {
    const { roomCode } = req.params;

    if (typeof roomCode !== "string" || !/^[A-Z0-9]{8}$/.test(roomCode)) {
      return res.status(400).json({
        message: "Invalid room code",
      });
    }

    const hostId = req.user?.userId;

    if (!hostId) {
      return res.status(401).json({
        message: "Unauthorized",
      });
    }

    const validation = updateRoomStatusSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        message: "Validation failed",
        errors: validation.error.flatten(),
      });
    }

    const result = await updateRoomStatus(
      roomCode,
      hostId,
      validation.data.status,
    );

    if (result.status === "ROOM_NOT_FOUND") {
      return res.status(404).json({
        message: "Room not found",
      });
    }

    if (result.status === "INVALID_TRANSITION") {
      return res.status(409).json({
        message: "Invalid room status transition",
      });
    }

    if (result.status === "ROOM_ALREADY_FINISHED") {
      return res.status(409).json({
        message: "Room is already finished",
      });
    }

    if (result.status === "NO_ACTIVE_SESSION") {
      return res.status(409).json({
        message: "No active game session found for this room",
      });
    }

    // แจ้งทุกคนในห้องว่าเกมจบแล้ว (หลังบันทึกสำเร็จ)
    req.app.get("io")?.to(`room:${roomCode}`).emit("game-finished", {
      room_code: roomCode,
      leaderboard: result.leaderboard,
      boss: result.boss,
    });

    return res.status(200).json({
      message: "Room status updated successfully",
      room: result.room,
    });
  } catch (error) {
    console.error("Update Room Status Error:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
}

export async function leaveRoomController(req: AuthRequest, res: Response) {
  const roomCode = req.params.roomCode;

  if (typeof roomCode !== "string" || !/^[A-Z0-9]{8}$/.test(roomCode)) {
    return res.status(400).json({
      message: "Invalid Room Code",
    });
  }

  // ยืนยันตัวตนผู้เล่นด้วย Session Token ที่ได้จากตอน Join
  const sessionToken = req.get("X-Session-Token");

  if (!sessionToken) {
    return res.status(401).json({
      message: "Session token required",
    });
  }

  if (!/^[a-f0-9]{64}$/i.test(sessionToken)) {
    return res.status(401).json({
      message: "Invalid session token",
    });
  }

  const schema = z.object({
    room_player_id: z.coerce.string().regex(/^[1-9]\d*$/, "Invalid Player ID"),
  });

  const validation = schema.safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      message: "Invalid request",
      errors: validation.error.flatten(),
    });
  }

  try {
    const result = await leaveRoom(
      roomCode,
      validation.data.room_player_id,
      sessionToken,
    );

    if (result.status === "ROOM_NOT_FOUND") {
      return res.status(404).json({
        message: "Room not found",
      });
    }

    if (result.status === "INVALID_TOKEN") {
      return res.status(401).json({
        message: "Invalid session token",
      });
    }

    if (result.status === "FORBIDDEN") {
      return res.status(403).json({
        message: "You can only leave the room as yourself",
      });
    }

    return res.status(200).json({
      message: "Player left room successfully",
      player: result.player,
    });
  } catch (error) {
    console.error("Leave Room Error:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
}

export async function kickPlayerController(
  req: AuthRequest,
  res: Response,
) {
  const { roomCode, roomPlayerId } = req.params;

  if (typeof roomCode !== "string" || !/^[A-Z0-9]{8}$/.test(roomCode)) {
    return res.status(400).json({
      message: "Invalid Room Code",
    });
  }

  if (typeof roomPlayerId !== "string" || !/^[1-9]\d*$/.test(roomPlayerId)) {
    return res.status(400).json({
      message: "Invalid Player ID",
    });
  }

  const hostId = req.user?.userId;

  if (!hostId) {
    return res.status(401).json({
      message: "Unauthorized",
    });
  }

  try {
    const result = await kickPlayer(roomCode, hostId, roomPlayerId);

    if (result.status === "ROOM_NOT_FOUND") {
      return res.status(404).json({
        message: "Room not found",
      });
    }

    if (result.status === "ROOM_NOT_WAITING") {
      return res.status(409).json({
        message: "Players can only be kicked while the room is waiting",
      });
    }

    if (result.status === "PLAYER_NOT_FOUND") {
      return res.status(404).json({
        message: "Player not found in this room",
      });
    }

    const io = req.app.get("io");

    if (io) {
      const socketRoom = `room:${roomCode}`;
      const sockets = await io.in(socketRoom).fetchSockets();

      // แจ้งคนที่ถูกเตะแล้วตัดการเชื่อมต่อ (อาจเปิดหลายแท็บ)
      for (const socket of sockets) {
        if (socket.data.roomPlayerId !== roomPlayerId) continue;

        socket.emit("kicked", { message: "You were removed by the host" });
        socket.data.roomPlayerId = undefined;
        socket.disconnect(true);
      }

      io.to(socketRoom).emit("player-kicked", {
        room_player_id: result.player.room_player_id,
        player_name: result.player.player_name,
      });
      io.to(socketRoom).emit("player-list-updated", {
        players: result.players,
      });
    }

    return res.status(200).json({
      message: "Player removed successfully",
      player: result.player,
    });
  } catch (error) {
    console.error("Kick Player Error:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
}

export async function getRoomQuestionsController(
  req: AuthRequest,
  res: Response,
) {
  const roomCode = req.params.roomCode;

  if (typeof roomCode !== "string" || !/^[A-Z0-9]{8}$/.test(roomCode)) {
    return res.status(400).json({
      message: "Invalid Room Code",
    });
  }

  const hostId = req.user?.userId;

  if (!hostId) {
    return res.status(401).json({
      message: "Unauthorized",
    });
  }

  try {
    const result = await getRoomQuestions(roomCode, hostId);

    if (result.status === "ROOM_NOT_FOUND") {
      return res.status(404).json({
        message: "Room not found",
      });
    }

    return res.status(200).json({
      message: "Questions retrieved successfully",
      total: result.questions.length,
      questions: result.questions,
    });
  } catch (error) {
    console.error("Get Room Questions Error:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
}

export async function startGameSessionController(
  req: AuthRequest,
  res: Response,
) {
  const roomCode = req.params.roomCode;

  if (typeof roomCode !== "string" || !/^[A-Z0-9]{8}$/.test(roomCode)) {
    return res.status(400).json({
      message: "Invalid Room Code",
    });
  }

  const hostId = req.user?.userId;

  if (!hostId) {
    return res.status(401).json({
      message: "Unauthorized",
    });
  }

  try {
    const result = await startGameSession(roomCode, hostId);

    if (result.status === "ROOM_NOT_FOUND") {
      return res.status(404).json({
        message: "Room not found",
      });
    }

    if (result.status === "ROOM_NOT_WAITING") {
      return res.status(409).json({
        message: "Room is not waiting",
      });
    }

    if (result.status === "SET_BLOCKED") {
      return res.status(403).json({
        message: "This question set was blocked by an admin",
      });
    }

    if (result.status === "NO_QUESTIONS") {
      return res.status(400).json({
        message: "Question set has no questions",
      });
    }

    if (result.status === "NO_PLAYERS") {
      return res.status(400).json({
        message: "No connected players in this room",
      });
    }

    if (result.status === "INVALID_QUESTION_DATA") {
      return res.status(400).json({
        message: "Some questions do not have a correct answer",
      });
    }

    // แจ้งทุกคนในห้องว่าเกมเริ่มแล้ว (หลังบันทึกสำเร็จ)
    req.app.get("io")?.to(`room:${roomCode}`).emit("game-started", {
      room_code: roomCode,
      session_id: result.session.session_id,
      session_number: result.session.session_number,
      total_questions: result.total_questions,
    });

    return res.status(201).json({
      message: "Game started successfully",
      session: result.session,
      total_players: result.total_players,
      total_questions: result.total_questions,
    });
  } catch (error) {
    console.error("Start Game Session Error:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
}

export async function getSessionQuestionsController(
  req: AuthRequest,
  res: Response,
) {
  const roomCode = req.params.roomCode;

  if (typeof roomCode !== "string" || !/^[A-Z0-9]{8}$/.test(roomCode)) {
    return res.status(400).json({
      message: "Invalid Room Code",
    });
  }

  const hostId = req.user?.userId;

  if (!hostId) {
    return res.status(401).json({
      message: "Unauthorized",
    });
  }

  try {
    const result = await getSessionQuestions(roomCode, hostId);

    if (result.status === "ROOM_NOT_FOUND") {
      return res.status(404).json({
        message: "Room not found",
      });
    }

    if (result.status === "NO_ACTIVE_SESSION") {
      return res.status(409).json({
        message: "No active game session found for this room",
      });
    }

    return res.status(200).json({
      message: "Session questions retrieved successfully",
      session_id: result.session_id,
      total: result.questions.length,
      questions: result.questions,
    });
  } catch (error) {
    console.error("Get Session Questions Error:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
}

export async function getLiveStandingsController(
  req: AuthRequest,
  res: Response,
) {
  const roomCode = req.params.roomCode;

  if (typeof roomCode !== "string" || !/^[A-Z0-9]{8}$/.test(roomCode)) {
    return res.status(400).json({
      message: "Invalid Room Code",
    });
  }

  const hostId = req.user?.userId;

  if (!hostId) {
    return res.status(401).json({
      message: "Unauthorized",
    });
  }

  try {
    const result = await getLiveStandings(roomCode, hostId);

    if (result.status === "ROOM_NOT_FOUND") {
      return res.status(404).json({
        message: "Room not found",
      });
    }

    if (result.status === "NO_ACTIVE_SESSION") {
      return res.status(409).json({
        message: "No active game session found for this room",
      });
    }

    return res.status(200).json({
      message: "Standings retrieved successfully",
      game_remaining_ms: result.game_remaining_ms,
      players: result.players,
    });
  } catch (error) {
    console.error("Get Live Standings Error:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
}

export async function getPlayerGameSessionController(
  req: AuthRequest,
  res: Response,
) {
  const roomCode = req.params.roomCode;

  if (typeof roomCode !== "string" || !/^[A-Z0-9]{8}$/.test(roomCode)) {
    return res.status(400).json({
      message: "Invalid Room Code",
    });
  }

  // ยืนยันตัวตนผู้เล่นด้วย Session Token ที่ได้จากตอน Join
  const sessionToken = req.get("X-Session-Token");

  if (!sessionToken) {
    return res.status(401).json({
      message: "Session token required",
    });
  }

  if (!/^[a-f0-9]{64}$/i.test(sessionToken)) {
    return res.status(401).json({
      message: "Invalid session token",
    });
  }

  const schema = z.object({
    room_player_id: z.coerce.string().regex(/^[1-9]\d*$/, "Invalid Player ID"),
  });

  const validation = schema.safeParse(req.query);

  if (!validation.success) {
    return res.status(400).json({
      message: "Invalid Player ID",
      errors: validation.error.flatten(),
    });
  }

  try {
    const result = await getPlayerGameSession(
      roomCode,
      validation.data.room_player_id,
      sessionToken,
    );

    if (result.status === "ROOM_NOT_FOUND") {
      return res.status(404).json({
        message: "Room not found",
      });
    }

    if (result.status === "INVALID_TOKEN") {
      return res.status(401).json({
        message: "Invalid session token",
      });
    }

    if (result.status === "FORBIDDEN") {
      return res.status(403).json({
        message: "You can only view your own game session",
      });
    }

    if (result.status === "SESSION_NOT_FOUND") {
      return res.status(404).json({
        message: "Game session not found for this player",
      });
    }

    return res.status(200).json({
      message: "Game session retrieved successfully",
      session: result.session,
    });
  } catch (error) {
    console.error("Get Player Game Session Error:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
}
