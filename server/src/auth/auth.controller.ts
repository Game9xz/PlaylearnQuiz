import { Request, Response } from "express";
import { z } from "zod";
import { registerUser } from "./auth.service";
import jwt from "jsonwebtoken";
import { loginUser } from "./auth.service";
import { getUserById } from "./auth.service";
import { AuthRequest } from "../middlewares/auth.middleware";

const registerSchema = z.object({
  username: z.string().min(3).max(50),
  email: z.string().email(),
  password: z.string().min(8),
  // เลือกได้แค่นักเรียน ค่าอื่น (รวมถึง super_admin) ถือเป็นครู
  role: z.unknown().optional().transform((role) => (role === "student" ? "student" as const : "teacher" as const)),
});

export async function register(req: Request, res: Response) {
  try {
    // 1. Validate request body
    const validation = registerSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        message: "Invalid input",
        errors: validation.error.issues,
      });
    }

    // 2. Register user
    const user = await registerUser(validation.data);

    // 3. Generate JWT
    const token = jwt.sign(
      { userId: user.user_id },
      process.env.JWT_SECRET as string,
      { expiresIn: "1d" },
    );

    // 4. Send response
    return res.status(201).json({
      message: "Registration successful",
      token,
      user,
    });
  } catch (error: any) {
    // Duplicate username or email
    if (error.code === "23505") {
      return res.status(409).json({
        message: "Username or email already exists",
      });
    }

    console.error("Register error:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
}

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function login(req: Request, res: Response) {
  try {
    // Validate input
    const validation = loginSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        message: "Invalid input",
        errors: validation.error.issues,
      });
    }

    const { email, password } = validation.data;

    // Login user
    const user = await loginUser(email, password);

    if (!user) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    // บอกว่าถูกระงับเฉพาะเมื่อรหัสผ่านถูกแล้ว
    const { is_active, ...profile } = user;

    if (!is_active) {
      return res.status(403).json({
        message: "Account is suspended",
      });
    }

    // Check JWT secret
    const secret = process.env.JWT_SECRET;

    if (!secret) {
      throw new Error("JWT_SECRET is not configured");
    }

    // Generate token
    const token = jwt.sign({ userId: user.user_id }, secret, {
      expiresIn: "1d",
    });

    return res.status(200).json({
      message: "Login successful",
      token,
      user: profile,
    });
  } catch (error) {
    console.error("Login error:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
}

export async function getMe(req: AuthRequest, res: Response) {
  try {
    const userId = req.user?.userId;

    if (!userId) {
      return res.status(401).json({
        message: "Unauthorized",
      });
    }

    const user = await getUserById(userId);

    if (!user) {
      return res.status(404).json({
        message: "User not found",
      });
    }

    return res.status(200).json({
      message: "User profile retrieved successfully",
      user,
    });
  } catch (error) {
    console.error("Get profile error:", error);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
}
