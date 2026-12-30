import { Router } from "express";
import { authenticateToken } from "../middlewares/auth.middleware";
import {
  exportGameController,
  getGameHistoryController,
} from "../controllers/export.controller";

// ต่อใต้ /api/rooms ก่อน roomRoutes ไม่อย่างนั้น /history จะถูกอ่านเป็นรหัสห้อง
const router = Router();

router.get("/history", authenticateToken, getGameHistoryController);
router.get("/:roomCode/export", authenticateToken, exportGameController);

export default router;
