import { pool } from "../config/database";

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
