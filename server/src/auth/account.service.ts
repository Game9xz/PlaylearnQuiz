import bcrypt from "bcrypt";
import { pool } from "../config/database";

// บัญชีตาม ADMIN_EMAIL ใน .env คือแอดมินหลัก: เพิ่มและปลดแอดมินได้คนเดียว ปลดไม่ได้
export const isPrimaryAdmin = (email: string | undefined) =>
  Boolean(email) &&
  email!.toLowerCase() === process.env.ADMIN_EMAIL?.toLowerCase();

export async function isPrimaryAdminAccount(userId: string) {
  const result = await pool.query(
    `SELECT email FROM users WHERE user_id = $1 AND role = 'super_admin'`,
    [userId],
  );

  return isPrimaryAdmin(result.rows[0]?.email);
}

// สิทธิ์และสถานะล่าสุดของบัญชี (ตรวจทุกคำขอ ระงับหรือถอดสิทธิ์จึงมีผลทันที)
export async function getAccountAccess(userId: string) {
  const result = await pool.query(
    `SELECT role, is_active
     FROM users
     WHERE user_id = $1`,
    [userId],
  );

  return result.rows[0] as { role: string; is_active: boolean } | undefined;
}

export async function checkPassword(userId: string, password: string) {
  const result = await pool.query(
    `SELECT password_hash FROM users WHERE user_id = $1`,
    [userId],
  );
  const hash = result.rows[0]?.password_hash;

  return Boolean(hash) && bcrypt.compare(password, hash);
}

export async function updateProfile(
  userId: string,
  data: { username?: string; email?: string; currentPassword?: string },
) {
  const found = await pool.query(
    `SELECT email, role FROM users WHERE user_id = $1`,
    [userId],
  );
  const email =
    data.email && data.email !== found.rows[0]?.email ? data.email : null;

  if (email) {
    // เปลี่ยนอีเมลแอดมินหลักแล้วระบบจะจำไม่ได้ว่าใครเป็นคนหลัก ต้องแก้ที่ .env
    if (found.rows[0].role === "super_admin" && isPrimaryAdmin(found.rows[0].email)) {
      return { status: "PRIMARY_EMAIL" as const };
    }

    // เปลี่ยนอีเมล = เปลี่ยนชื่อที่ใช้ login จึงต้องยืนยันรหัสผ่าน
    if (!(await checkPassword(userId, data.currentPassword ?? ""))) {
      return { status: "WRONG_PASSWORD" as const };
    }

    const taken = await pool.query(
      `SELECT 1 FROM users WHERE LOWER(email) = LOWER($1) AND user_id <> $2`,
      [email, userId],
    );

    if (taken.rows.length > 0) {
      return { status: "DUPLICATE" as const };
    }
  }

  const result = await pool.query(
    `UPDATE users
     SET username = COALESCE($2, username),
         email = COALESCE($3, email),
         updated_at = NOW()
     WHERE user_id = $1
     RETURNING user_id, username, email, role, created_at`,
    [userId, data.username ?? null, email],
  );

  return { status: "SUCCESS" as const, user: result.rows[0] };
}

export async function setPassword(userId: string, password: string) {
  await pool.query(
    `UPDATE users SET password_hash = $2, updated_at = NOW() WHERE user_id = $1`,
    [userId, await bcrypt.hash(password, 12)],
  );
}
