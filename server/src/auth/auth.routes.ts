import { Router } from "express";
import {
  register,
  login,
  getMe,
  updateMe,
  changePassword,
  deleteMe,
} from "./auth.controller";
import { authenticateAnyRole } from "../middlewares/auth.middleware";
import { loginLimiters, passwordLimiter, registerLimiter } from "../config/security";
const router = Router();

router.post("/register", registerLimiter, register);
router.post("/login", ...loginLimiters, login);

// Protected Route
router.get("/me", authenticateAnyRole, getMe);
router.patch("/me", authenticateAnyRole, passwordLimiter, updateMe);
router.put("/password", authenticateAnyRole, passwordLimiter, changePassword);
router.delete("/me", authenticateAnyRole, passwordLimiter, deleteMe);

export default router;
