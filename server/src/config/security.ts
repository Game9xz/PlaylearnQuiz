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

// นับเฉพาะครั้งที่ล้มเหลว ครูที่ login ถูกจึงไม่โดนจำกัด
export const loginLimiter = limit(15, 10, { skipSuccessfulRequests: true });

export const registerLimiter = limit(60, 20);

// นักเรียนทั้งห้องมักใช้ IP เดียวกัน จึงต้องเผื่อไว้สำหรับ 150 คน
export const joinLimiter = limit(10, 600);
