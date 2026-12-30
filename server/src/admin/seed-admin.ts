import bcrypt from "bcrypt";
import { z } from "zod";
import { pool } from "../config/database";

// สร้าง Super Admin คนแรกจาก ADMIN_EMAIL / ADMIN_PASSWORD ใน .env
// ไม่เขียนทับรหัสผ่านของบัญชีที่มีอยู่แล้ว
export async function seedSuperAdmin() {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;

  if (!email || !password) {
    return;
  }

  if (!z.string().email().safeParse(email).success || password.length < 8) {
    console.warn(
      "Super admin not created: ADMIN_EMAIL must be a valid email and ADMIN_PASSWORD at least 8 characters",
    );
    return;
  }

  const existing = await pool.query(
    `SELECT user_id, password_hash, role
     FROM users
     WHERE email = $1`,
    [email],
  );

  const user = existing.rows[0];

  if (!user) {
    await pool.query(
      `INSERT INTO users (username, email, password_hash, role)
       VALUES ($1, $2, $3, 'super_admin')`,
      [
        process.env.ADMIN_USERNAME || "superadmin",
        email,
        await bcrypt.hash(password, 12),
      ],
    );
    console.log("Super admin account created");
    return;
  }

  if (user.role === "super_admin") {
    return;
  }

  // มีคนใช้อีเมลนี้อยู่แล้ว: เลื่อนสิทธิ์เฉพาะเมื่อรู้รหัสผ่านตรงกับ .env
  if (!(await bcrypt.compare(password, user.password_hash))) {
    console.warn(
      "Super admin not created: the ADMIN_EMAIL account exists with a different password",
    );
    return;
  }

  await pool.query(`UPDATE users SET role = 'super_admin' WHERE user_id = $1`, [
    user.user_id,
  ]);
  console.log("Existing account promoted to super admin");
}
