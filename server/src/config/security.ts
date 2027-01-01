import dotenv from "dotenv";
import { rateLimit } from "express-rate-limit";

dotenv.config();

// เว็บที่อนุญาตให้เรียกจาก Browser คั่นหลายค่าด้วย , (ไม่ตั้ง = อนุญาตทุกเว็บ)
const origins = process.env.CLIENT_ORIGIN?.split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

export const corsOrigin = origins?.length ? origins : "*";

// จำกัดจำนวนคำขอต่อ IP (เก็บในหน่วยความจำ รีเซ็ตเมื่อ restart server)
function limit(
  windowMinutes: number,
  max: number,
  options: { skipSuccessfulRequests?: boolean } = {},
) {
  return rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit: max,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { message: "Too many requests, please try again later" },
    ...options,
  });
}

// นักเรียนทั้งห้องใช้ IP เดียวกัน จึงจำกัดรายอีเมลเป็นหลัก แล้วจำกัดราย IP อีกชั้น
// นับเฉพาะครั้งที่ล้มเหลว คนที่ login ถูกจึงไม่โดนจำกัด
export const loginLimiters = [
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    identifier: "login-account",
    keyGenerator: (req) => String(req.body?.email ?? "").trim().toLowerCase(),
    message: { message: "Too many requests, please try again later" },
  }),
  limit(15, 100, { skipSuccessfulRequests: true }),
];

// เดารหัสผ่านปัจจุบันจาก token ที่หลุดไม่ได้ นับรายบัญชี (ใช้หลัง authenticate)
// นับเฉพาะครั้งที่ใส่รหัสผ่านผิด controller ตั้ง res.locals.wrongPassword ให้ error อื่น เช่น ชื่อซ้ำ ไม่นับ
export const passwordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  identifier: "password-check",
  requestWasSuccessful: (_req, res) => !res.locals.wrongPassword,
  keyGenerator: (req) => (req as { user?: { userId: string } }).user?.userId ?? "anonymous",
  message: { message: "Too many requests, please try again later" },
});

// เผื่อสมัครพร้อมกันทั้งห้องจาก IP เดียว
export const registerLimiter = limit(60, 200);

// นักเรียนทั้งห้องมักใช้ IP เดียวกัน จึงต้องเผื่อไว้สำหรับ 150 คน
export const joinLimiter = limit(10, 600);

// ทำการบ้านยิงข้อละ 2 คำขอ เผื่อทั้งห้องทำพร้อมกันจาก IP เดียว
export const homeworkLimiter = limit(10, 6000);
