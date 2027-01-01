import { Router } from "express";
import { getMe } from "../auth/auth.controller";
import { authenticateToken } from "../middlewares/auth.middleware";
import { requirePrimaryAdmin, requireSuperAdmin } from "./admin.middleware";
import { passwordLimiter } from "../config/security";
import {
  closeRoomController,
  listRoomsController,
  getQuestionSetController,
  getStatsController,
  getTeacherController,
  listQuestionSetsController,
  listTeachersController,
  setQuestionSetBlockedController,
  setTeacherStatusController,
  deleteUserController,
  listAdminsController,
  createAdminController,
  removeAdminController,
} from "./admin.controller";

const router = Router();

// ทุกเส้นทางใต้ /api/admin ต้องเป็น super_admin
router.use(authenticateToken, requireSuperAdmin);

router.get("/me", getMe);
router.get("/admins", listAdminsController);
router.post("/admins", requirePrimaryAdmin, passwordLimiter, createAdminController);
router.delete("/admins/:userId", requirePrimaryAdmin, passwordLimiter, removeAdminController);

// ภาพรวมระบบ
router.get("/stats", getStatsController);

// จัดการครู
router.get("/users", listTeachersController);
router.get("/users/:userId", getTeacherController);
router.patch("/users/:userId/status", setTeacherStatusController);
router.delete("/users/:userId", deleteUserController);

// ดูแลชุดคำถาม
router.get("/question-sets", listQuestionSetsController);
router.get("/question-sets/:setId", getQuestionSetController);
router.patch("/question-sets/:setId/block", setQuestionSetBlockedController);

// ดูแลห้องเกม
router.get("/rooms", listRoomsController);
router.patch("/rooms/:roomCode/close", closeRoomController);

export default router;
