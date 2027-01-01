import { Response, NextFunction } from "express";
import { AuthRequest } from "../middlewares/auth.middleware";
import { isPrimaryAdminAccount } from "../auth/account.service";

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

// ใช้ต่อจาก requireSuperAdmin: เฉพาะแอดมินหลัก
export async function requirePrimaryAdmin(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    if (!(await isPrimaryAdminAccount(req.user!.userId))) {
      return res.status(403).json({
        message: "Only the primary admin can manage admins",
      });
    }
  } catch (error) {
    console.error("Primary admin check error:", error);
    return res.status(500).json({ message: "Internal server error" });
  }

  next();
}
