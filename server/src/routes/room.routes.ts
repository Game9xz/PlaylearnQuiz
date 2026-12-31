import { Router } from "express";
import { authenticateToken } from "../middlewares/auth.middleware";
import { joinLimiter } from "../config/security";
import {
  createRoomController,
  getRoomDetailsController,
  joinRoomController,
  getRoomPlayersController,
  updateRoomStatusController,
} from "../controllers/room.controller";
import {
  leaveRoomController,
  getRoomQuestionsController,
  startGameSessionController,
  getPlayerGameSessionController,
  getSessionQuestionsController,
  kickPlayerController,
  getLiveStandingsController,
} from "../controllers/room.controller";

const router = Router();

// Create Room
router.post("/", authenticateToken, createRoomController);
// Join Room
router.post("/join", joinLimiter, joinRoomController);
router.post("/:roomCode/start", authenticateToken, startGameSessionController);
// Get Room Details
router.get("/:roomCode", authenticateToken, getRoomDetailsController);
// Get Room Players
router.get("/:roomCode/players", authenticateToken, getRoomPlayersController);
// Kick Player (Host, ตอนรอผู้เล่น)
router.delete(
  "/:roomCode/players/:roomPlayerId",
  authenticateToken,
  kickPlayerController,
);
// Update Room Status
router.get("/:roomCode/session", getPlayerGameSessionController);
// Get Session Questions (Host)
router.get(
  "/:roomCode/session/questions",
  authenticateToken,
  getSessionQuestionsController,
);

// Live Standings (Host)
router.get(
  "/:roomCode/session/standings",
  authenticateToken,
  getLiveStandingsController,
);

router.patch(
  "/:roomCode/status",
  authenticateToken,
  updateRoomStatusController,
);
router.get(
  "/:roomCode/questions",
  authenticateToken,
  getRoomQuestionsController,
);
router.patch("/:roomCode/leave", leaveRoomController);

export default router;
