import { Response, NextFunction } from "express";
import { AuthRequest } from "../middlewares/auth.middleware";

// ใช้ต่อจาก authenticateToken ซึ่งอ่าน role ล่าสุดจาก Database ให้แล้ว
export function requireSuperAdmin(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) {
  if (req.user?.role !== "super_admin") {
    return res.status(403).json({
      message: "Super admin access required",
    });
  }

  next();
}
