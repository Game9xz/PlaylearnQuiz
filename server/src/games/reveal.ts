import { pool } from "../config/database";

// เฉลยให้เฉพาะคนที่ตอบ เมื่อตอบผิดและครูเปิดไว้ตอนสร้างห้อง (classic เฉลยตอนจบข้อแทน)
export async function revealAnswer(
  roomId: string,
  isCorrect: boolean,
  correctKey: string,
) {
  if (isCorrect) return {};

  const result = await pool.query(
    `SELECT show_answer FROM rooms WHERE room_id = $1`,
    [roomId],
  );

  return result.rows[0]?.show_answer ? { correct_option_key: correctKey } : {};
}
