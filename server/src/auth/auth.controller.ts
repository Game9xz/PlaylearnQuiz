import { Request, Response } from "express";
import { z } from "zod";
import { registerUser } from "./auth.service";
import jwt from "jsonwebtoken";
import { loginUser } from "./auth.service";
import { getUserById } from "./auth.service";
import { AuthRequest } from "../middlewares/auth.middleware";
import { checkPassword, setPassword, updateProfile } from "./account.service";
import { deleteUser } from "../admin/admin.service";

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

// ---------- จัดการบัญชีตัวเอง ----------
const profileSchema = z
  .object({
    username: z.string().trim().min(3).max(50).optional(),
    email: z.string().trim().email().optional(),
    current_password: z.string().optional(),
  })
  .refine((data) => data.username !== undefined || data.email !== undefined);

const passwordSchema = z.object({
  current_password: z.string().min(1),
  new_password: z.string().min(8),
});

const deleteAccountSchema = z.object({ password: z.string().min(1) });

// ใช้ 400 ไม่ใช่ 401 เพราะหน้าเว็บถือว่า 401 คือ token หมดอายุแล้วออกจากระบบ
const WRONG_PASSWORD = { message: "Current password is incorrect" };

export async function updateMe(req: AuthRequest, res: Response) {
  const body = profileSchema.safeParse(req.body ?? {});

  if (!body.success) {
    return res.status(400).json({ message: "Invalid input", errors: body.error.issues });
  }

  try {
    const { username, email, current_password } = body.data;
    const result = await updateProfile(req.user!.userId, {
      username,
      email,
      currentPassword: current_password,
    });

    if (result.status === "WRONG_PASSWORD") {
      res.locals.wrongPassword = true;
      return res.status(400).json(WRONG_PASSWORD);
    }

    if (result.status === "PRIMARY_EMAIL") {
      return res.status(409).json({ message: "The primary admin email is set on the server" });
    }

    if (result.status === "DUPLICATE") {
      return res.status(409).json({ message: "Username or email already exists" });
    }

    return res.status(200).json({ message: "Profile updated", user: result.user });
  } catch (error: any) {
    if (error.code === "23505") {
      return res.status(409).json({ message: "Username or email already exists" });
    }

    console.error("Update profile error:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function changePassword(req: AuthRequest, res: Response) {
  const body = passwordSchema.safeParse(req.body ?? {});

  if (!body.success) {
    return res.status(400).json({ message: "Invalid input", errors: body.error.issues });
  }

  try {
    const userId = req.user!.userId;

    if (!(await checkPassword(userId, body.data.current_password))) {
      res.locals.wrongPassword = true;
      return res.status(400).json(WRONG_PASSWORD);
    }

    await setPassword(userId, body.data.new_password);

    return res.status(200).json({ message: "Password updated" });
  } catch (error) {
    console.error("Change password error:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
}

const DELETE_ERRORS = {
  NOT_FOUND: [404, "User not found"],
  IS_ADMIN: [403, "Admin account cannot be deleted"],
  HAS_ADMIN_HISTORY: [409, "This account has admin history, suspend it instead"],
  GAME_IN_PROGRESS: [409, "You have a game in progress"],
  SETS_IN_USE: [409, "Your question sets are used by other teachers' rooms"],
} as const;

export async function deleteMe(req: AuthRequest, res: Response) {
  const body = deleteAccountSchema.safeParse(req.body ?? {});

  if (!body.success) {
    return res.status(400).json({ message: "Invalid input", errors: body.error.issues });
  }

  try {
    const userId = req.user!.userId;

    if (!(await checkPassword(userId, body.data.password))) {
      res.locals.wrongPassword = true;
      return res.status(400).json(WRONG_PASSWORD);
    }

    const result = await deleteUser({ adminId: null, userId, reason: null });

    if (result.status !== "SUCCESS") {
      const [status, message] = DELETE_ERRORS[result.status];
      return res.status(status).json({ message });
    }

    // แจ้งผู้เล่นในห้องที่ยังรออยู่ และตัด socket ครูของบัญชีนี้
    const io = req.app.get("io");

    if (io) {
      for (const roomCode of result.closedRooms) {
        io.to(`room:${roomCode}`).emit("room-closed", { room_code: roomCode });
      }

      for (const socket of await io.fetchSockets()) {
        if (socket.data.userId === userId) socket.disconnect(true);
      }
    }

    return res.status(200).json({ message: "Account deleted" });
  } catch (error) {
    console.error("Delete account error:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
}
