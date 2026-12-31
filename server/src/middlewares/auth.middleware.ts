import { Request, Response, NextFunction } from "express";
import jwt, { JwtPayload } from "jsonwebtoken";
import { getAccountAccess } from "../auth/account.service";

export interface AuthRequest extends Request {
  user?: {
    userId: string;
    role: string;
  };
}

async function authenticate(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
  allowStudent: boolean,
) {
  let userId: string;

  try {
    const authHeader = req.headers.authorization;

    // Check Bearer Token
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        message: "Access denied. Token required.",
      });
    }

    const token = authHeader.split(" ")[1];
    const secret = process.env.JWT_SECRET;

    if (!secret) {
      console.error("JWT_SECRET is not configured");

      return res.status(500).json({
        message: "Server configuration error",
      });
    }

    // Verify JWT
    const decoded = jwt.verify(token, secret) as JwtPayload;

    if (
      typeof decoded !== "object" ||
      decoded === null ||
      (typeof decoded.userId !== "string" && typeof decoded.userId !== "number")
    ) {
      return res.status(401).json({
        message: "Invalid token payload",
      });
    }

    userId = String(decoded.userId);
  } catch (error) {
    return res.status(401).json({
      message: "Invalid or expired token",
    });
  }

  try {
    const account = await getAccountAccess(userId);

    if (!account) {
      return res.status(401).json({
        message: "Invalid or expired token",
      });
    }

    if (!account.is_active) {
      return res.status(403).json({
        message: "Account is suspended",
      });
    }

    // ปิดไว้ก่อนเสมอ: บัญชีนักเรียนใช้ได้เฉพาะ endpoint ที่เปิดให้
    if (account.role === "student" && !allowStudent) {
      return res.status(403).json({
        message: "Teacher account required",
      });
    }

    // Attach user information to request
    req.user = {
      userId,
      role: account.role,
    };
  } catch (error) {
    console.error("Authentication error:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }

  next();
}

export const authenticateToken = (req: AuthRequest, res: Response, next: NextFunction) =>
  authenticate(req, res, next, false);

export const authenticateAnyRole = (req: AuthRequest, res: Response, next: NextFunction) =>
  authenticate(req, res, next, true);
