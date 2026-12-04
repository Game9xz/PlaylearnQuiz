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
  type RoomStatus,
} from "../services/room.service";
import {
  leaveRoom,
  getRoomQuestions,
  startGameSession,
  getPlayerGameSession,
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
  status: z.enum(["in_progress", "finished"]),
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
    });

    // 4. ตรวจสอบ Question Set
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
      validation.data.status as RoomStatus,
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

  const result = await leaveRoom(roomCode, validation.data.room_player_id);

  if (result.status === "PLAYER_NOT_FOUND") {
    return res.status(404).json({
      message: "Player not found in this room",
    });
  }

  return res.status(200).json({
    message: "Player left room successfully",
    player: result.player,
  });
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

  return res.status(201).json({
    message: "Game started successfully",
    session: result.session,
    total_players: result.total_players,
    total_questions: result.total_questions,
  });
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

  const session = await getPlayerGameSession(
    roomCode,
    validation.data.room_player_id,
  );

  if (!session) {
    return res.status(404).json({
      message: "Game session not found for this player",
    });
  }

  return res.status(200).json({
    message: "Game session retrieved successfully",
    session,
  });
}
