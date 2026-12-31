import { Response } from "express";
import type { Server } from "socket.io";
import { z } from "zod";
import { AuthRequest } from "../middlewares/auth.middleware";
import { updateRoomStatus } from "../services/room.service";
import {
  findRoom,
  getQuestionSet,
  getStats,
  getTeacher,
  listQuestionSets,
  listRooms,
  listTeachers,
  logAdminAction,
  markRoomFinished,
  setQuestionSetBlocked,
  setTeacherStatus,
  deleteUser,
} from "./admin.service";

const listSchema = z.object({
  search: z.string().trim().max(100).default(""),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const statusSchema = z.object({
  is_active: z.boolean(),
  reason: z.string().trim().max(500).optional(),
});

const isId = (value: unknown): value is string =>
  typeof value === "string" && /^[1-9]\d{0,17}$/.test(value);

function serverError(res: Response, label: string, error: unknown) {
  console.error(label, error);
  return res.status(500).json({ message: "Internal server error" });
}

export async function listTeachersController(req: AuthRequest, res: Response) {
  const query = listSchema.safeParse(req.query);

  if (!query.success) {
    return res.status(400).json({
      message: "Validation failed",
      errors: query.error.flatten(),
    });
  }

  try {
    const { search, page, limit } = query.data;
    const result = await listTeachers(search, page, limit);

    return res.status(200).json({ ...result, page, limit });
  } catch (error) {
    return serverError(res, "List teachers error:", error);
  }
}

export async function getTeacherController(req: AuthRequest, res: Response) {
  const { userId } = req.params;

  if (!isId(userId)) {
    return res.status(400).json({ message: "Invalid user ID" });
  }

  try {
    const user = await getTeacher(userId);

    if (!user) {
      return res.status(404).json({ message: "Teacher not found" });
    }

    return res.status(200).json({ user });
  } catch (error) {
    return serverError(res, "Get teacher error:", error);
  }
}

// ตัดการเชื่อมต่อของครู จบเกมที่กำลังเล่น และแจ้งห้องที่ถูกปิด
async function disconnectTeacher(
  io: Server,
  userId: string,
  activeRooms: string[],
  closedRooms: string[],
) {
  for (const socket of await io.fetchSockets()) {
    if (socket.data.userId !== userId) continue;

    socket.emit("account-suspended", { message: "Account is suspended" });
    socket.disconnect(true);
  }

  for (const roomCode of activeRooms) {
    const result = await updateRoomStatus(roomCode, userId, "finished");

    if (result.status === "SUCCESS") {
      io.to(`room:${roomCode}`).emit("game-finished", {
        room_code: roomCode,
        leaderboard: result.leaderboard,
        boss: result.boss,
      });
    }
  }

  for (const roomCode of closedRooms) {
    io.to(`room:${roomCode}`).emit("room-closed", { room_code: roomCode });
  }
}

export async function setTeacherStatusController(
  req: AuthRequest,
  res: Response,
) {
  const { userId } = req.params;

  if (!isId(userId)) {
    return res.status(400).json({ message: "Invalid user ID" });
  }

  const body = statusSchema.safeParse(req.body);

  if (!body.success) {
    return res.status(400).json({
      message: "Validation failed",
      errors: body.error.flatten(),
    });
  }

  try {
    const result = await setTeacherStatus({
      adminId: req.user!.userId,
      userId,
      isActive: body.data.is_active,
      reason: body.data.reason ?? null,
    });

    if (result.status === "NOT_FOUND") {
      return res.status(404).json({ message: "Teacher not found" });
    }

    if (result.status === "NOT_A_TEACHER") {
      return res.status(403).json({
        message: "Admin accounts cannot be suspended",
      });
    }

    const io = req.app.get("io");

    if (io && !body.data.is_active) {
      await disconnectTeacher(
        io,
        userId,
        result.activeRooms,
        result.closedRooms,
      );
    }

    return res.status(200).json({
      message: body.data.is_active ? "User unsuspended" : "User suspended",
      user: result.user,
      ended_games: result.activeRooms.length,
      closed_rooms: result.closedRooms.length,
    });
  } catch (error) {
    return serverError(res, "Set teacher status error:", error);
  }
}

const deleteSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

const DELETE_ERRORS = {
  NOT_FOUND: [404, "User not found"],
  IS_ADMIN: [403, "Admin accounts cannot be deleted"],
  GAME_IN_PROGRESS: [409, "User has a game in progress"],
  SETS_IN_USE: [409, "User's question sets are used by other teachers' rooms"],
} as const;

export async function deleteUserController(req: AuthRequest, res: Response) {
  const { userId } = req.params;

  if (!isId(userId)) {
    return res.status(400).json({ message: "Invalid user ID" });
  }

  const body = deleteSchema.safeParse(req.body ?? {});

  if (!body.success) {
    return res.status(400).json({
      message: "Validation failed",
      errors: body.error.flatten(),
    });
  }

  try {
    const result = await deleteUser({
      adminId: req.user!.userId,
      userId,
      reason: body.data.reason ?? null,
    });

    if (result.status !== "SUCCESS") {
      const [status, message] = DELETE_ERRORS[result.status];
      return res.status(status).json({ message });
    }

    const io = req.app.get("io");

    if (io) {
      await disconnectTeacher(io, userId, [], result.closedRooms);
    }

    return res.status(200).json({ message: "User deleted" });
  } catch (error) {
    return serverError(res, "Delete user error:", error);
  }
}

// ---------- ชุดคำถาม ----------
const listSetsSchema = listSchema.extend({
  filter: z.enum(["all", "public", "blocked"]).default("all"),
});

const blockSchema = z.object({
  is_blocked: z.boolean(),
  reason: z.string().trim().max(500).optional(),
});

export async function listQuestionSetsController(
  req: AuthRequest,
  res: Response,
) {
  const query = listSetsSchema.safeParse(req.query);

  if (!query.success) {
    return res.status(400).json({
      message: "Validation failed",
      errors: query.error.flatten(),
    });
  }

  try {
    const { search, filter, page, limit } = query.data;
    const result = await listQuestionSets(search, filter, page, limit);

    return res.status(200).json({ ...result, page, limit });
  } catch (error) {
    return serverError(res, "List question sets error:", error);
  }
}

export async function getQuestionSetController(
  req: AuthRequest,
  res: Response,
) {
  const { setId } = req.params;

  if (!isId(setId)) {
    return res.status(400).json({ message: "Invalid question set ID" });
  }

  try {
    const questionSet = await getQuestionSet(setId);

    if (!questionSet) {
      return res.status(404).json({ message: "Question set not found" });
    }

    return res.status(200).json({ questionSet });
  } catch (error) {
    return serverError(res, "Get question set error:", error);
  }
}

export async function setQuestionSetBlockedController(
  req: AuthRequest,
  res: Response,
) {
  const { setId } = req.params;

  if (!isId(setId)) {
    return res.status(400).json({ message: "Invalid question set ID" });
  }

  const body = blockSchema.safeParse(req.body);

  if (!body.success) {
    return res.status(400).json({
      message: "Validation failed",
      errors: body.error.flatten(),
    });
  }

  try {
    const questionSet = await setQuestionSetBlocked({
      adminId: req.user!.userId,
      setId,
      isBlocked: body.data.is_blocked,
      reason: body.data.reason ?? null,
    });

    if (!questionSet) {
      return res.status(404).json({ message: "Question set not found" });
    }

    return res.status(200).json({
      message: body.data.is_blocked
        ? "Question set removed from public"
        : "Question set unblocked",
      questionSet,
    });
  } catch (error) {
    return serverError(res, "Block question set error:", error);
  }
}

// ---------- ห้องเกม ----------
const listRoomsSchema = listSchema.extend({
  status: z.enum(["all", "waiting", "in_progress", "finished"]).default("all"),
});

const closeRoomSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

export async function listRoomsController(req: AuthRequest, res: Response) {
  const query = listRoomsSchema.safeParse(req.query);

  if (!query.success) {
    return res.status(400).json({
      message: "Validation failed",
      errors: query.error.flatten(),
    });
  }

  try {
    const { search, status, page, limit } = query.data;
    const result = await listRooms(search, status, page, limit);

    return res.status(200).json({ ...result, page, limit });
  } catch (error) {
    return serverError(res, "List rooms error:", error);
  }
}

export async function closeRoomController(req: AuthRequest, res: Response) {
  const { roomCode } = req.params;

  if (typeof roomCode !== "string" || !/^[A-Z0-9]{8}$/.test(roomCode)) {
    return res.status(400).json({ message: "Invalid Room Code" });
  }

  const body = closeRoomSchema.safeParse(req.body ?? {});

  if (!body.success) {
    return res.status(400).json({
      message: "Validation failed",
      errors: body.error.flatten(),
    });
  }

  try {
    const room = await findRoom(roomCode);

    if (!room) {
      return res.status(404).json({ message: "Room not found" });
    }

    if (room.status === "finished") {
      return res.status(409).json({ message: "Room is already finished" });
    }

    const io: Server | undefined = req.app.get("io");
    let gameEnded = false;

    if (room.status === "in_progress") {
      // จบแบบเดียวกับที่ครูกดจบ นักเรียนจึงได้เห็นผลคะแนน
      const result = await updateRoomStatus(
        roomCode,
        String(room.host_id),
        "finished",
      );

      if (result.status === "SUCCESS") {
        gameEnded = true;
        io?.to(`room:${roomCode}`).emit("game-finished", {
          room_code: roomCode,
          leaderboard: result.leaderboard,
          boss: result.boss,
        });
      } else if (result.status !== "NO_ACTIVE_SESSION") {
        return res.status(409).json({ message: "Room is already finished" });
      }
    }

    if (!gameEnded) {
      if (!(await markRoomFinished(room.room_id, room.status))) {
        return res.status(409).json({
          message: "Room status changed, please try again",
        });
      }

      io?.to(`room:${roomCode}`).emit("room-closed", { room_code: roomCode });
    }

    await logAdminAction(req.user!.userId, "close_room", "room", room.room_id, {
      reason: body.data.reason ?? null,
      room_code: roomCode,
      previous_status: room.status,
    });

    return res.status(200).json({
      message: "Room closed",
      room_code: roomCode,
      game_ended: gameEnded,
    });
  } catch (error) {
    return serverError(res, "Close room error:", error);
  }
}

// ---------- ภาพรวมระบบ ----------
export async function getStatsController(req: AuthRequest, res: Response) {
  try {
    return res.status(200).json(await getStats());
  } catch (error) {
    return serverError(res, "Get stats error:", error);
  }
}
