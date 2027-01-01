import { randomUUID } from "crypto";
import dotenv from "dotenv";
import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import { pool } from "../config/database";

dotenv.config();

// บน Railway ตั้ง UPLOAD_DIR ให้ชี้ไปที่ Volume ไม่งั้นรูปหายตอน deploy
export const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || "uploads");
export const URL_PREFIX = "/uploads/";

// ดูชนิดจากเนื้อไฟล์ ไม่เชื่อ Content-Type ที่ผู้ส่งแจ้ง
function detectExtension(data: Buffer) {
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "jpg";
  if (data.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) {
    return "png";
  }
  if (
    data.subarray(0, 4).toString("latin1") === "RIFF" &&
    data.subarray(8, 12).toString("latin1") === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

// คืน null ถ้าไม่ใช่ JPG, PNG หรือ WebP
export async function saveImage(data: Buffer) {
  const extension = detectExtension(data);
  if (!extension) return null;

  // ชื่อสุ่ม ไม่ใช้ชื่อจากผู้ใช้
  const name = `${randomUUID()}.${extension}`;
  await mkdir(UPLOAD_DIR, { recursive: true });
  await writeFile(path.join(UPLOAD_DIR, name), data);

  return URL_PREFIX + name;
}

// ไฟล์เดียวใช้ร่วมกันได้ (ชุดที่คัดลอก, สำเนาคำถามของเกม) ลบเมื่อไม่มีแถวไหนอ้างถึงแล้ว
// เรียกหลัง COMMIT และไม่โยน error เพราะไฟล์ค้างไม่ควรทำให้คำขอล้มเหลว
export async function removeImagesIfUnused(urls: (string | null)[]) {
  for (const url of new Set(urls)) {
    if (!url) continue;

    try {
      const used = await pool.query(
        `SELECT 1 FROM questions WHERE image_url = $1
         UNION ALL
         SELECT 1 FROM session_questions WHERE image_url = $1
         UNION ALL
         SELECT 1 FROM question_sets WHERE cover_url = $1
         UNION ALL
         SELECT 1 FROM homeworks
          WHERE questions @> jsonb_build_array(jsonb_build_object('image_url', $1::text))
         LIMIT 1`,
        [url],
      );

      if (used.rows.length === 0) {
        await unlink(path.join(UPLOAD_DIR, path.basename(url)));
      }
    } catch (error) {
      console.error("Remove image error:", url, error);
    }
  }
}
