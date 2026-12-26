import { Router } from "express";
import { register, login, getMe } from "../controllers/auth.controller";
import { authenticateToken } from "../middlewares/auth.middleware";
import { loginLimiter, registerLimiter } from "../config/security";
const router = Router();

router.post("/register", registerLimiter, register);
router.post("/login", loginLimiter, login);

// Protected Route
router.get("/me", authenticateToken, getMe);

export default router;
