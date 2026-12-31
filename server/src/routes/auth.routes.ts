import { Router } from "express";
import { register, login, getMe } from "../auth/auth.controller";
import { authenticateToken } from "../middlewares/auth.middleware";
import { loginLimiters, registerLimiter } from "../config/security";
const router = Router();

router.post("/register", registerLimiter, register);
router.post("/login", ...loginLimiters, login);

// Protected Route
router.get("/me", authenticateToken, getMe);

export default router;
