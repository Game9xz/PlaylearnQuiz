import { Router } from "express";
import { getMe } from "../controllers/auth.controller";
import { authenticateToken } from "../middlewares/auth.middleware";
import { requireSuperAdmin } from "./admin.middleware";

const router = Router();

// ทุกเส้นทางใต้ /api/admin ต้องเป็น super_admin
router.use(authenticateToken, requireSuperAdmin);

router.get("/me", getMe);

export default router;
