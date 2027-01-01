import { pool } from "../config/database";
import { removeImagesIfUnused } from "../images/image.storage";

// ---------- รายชื่อผู้ใช้ (ครูและนักเรียน) ----------
export async function listTeachers(search: string, page: number, limit: number) {
  // ให้ % และ _ ที่พิมพ์มาเป็นตัวอักษรธรรมดา
  const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
  const where = `role IN ('teacher', 'student') AND (username ILIKE $1 OR email ILIKE $1)`;

  const total = await pool.query(
    `SELECT COUNT(*)::int AS total FROM users WHERE ${where}`,
    [pattern],
  );

  const users = await pool.query(
    `SELECT user_id, username, email, role, is_active, created_at
     FROM users
     WHERE ${where}
     ORDER BY user_id DESC
     LIMIT $2 OFFSET $3`,
    [pattern, limit, (page - 1) * limit],
  );

  return { total: total.rows[0].total as number, users: users.rows };
}

// ---------- รายละเอียดครู ----------
export async function getTeacher(userId: string) {
  const result = await pool.query(
    `SELECT
       u.user_id,
       u.username,
       u.email,
       u.role,
       u.is_active,
       u.created_at,
       (SELECT COUNT(*)::int FROM question_sets s WHERE s.user_id = u.user_id)
         AS question_set_count,
       (SELECT COUNT(*)::int FROM rooms r WHERE r.host_id = u.user_id)
         AS room_count,
       GREATEST(
         (SELECT MAX(s.updated_at) FROM question_sets s WHERE s.user_id = u.user_id),
         (SELECT MAX(r.created_at) FROM rooms r WHERE r.host_id = u.user_id)
       ) AS last_activity_at
     FROM users u
     WHERE u.user_id = $1
       AND u.role IN ('teacher', 'student')`,
    [userId],
  );

  return result.rows[0] ?? null;
}

// ---------- ระงับ / ปลดระงับ ----------
export async function setTeacherStatus(data: {
  adminId: string;
  userId: string;
  isActive: boolean;
  reason: string | null;
}) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const found = await client.query(
      `SELECT role FROM users WHERE user_id = $1 FOR UPDATE`,
      [data.userId],
    );

    if (found.rows.length === 0) {
      await client.query("ROLLBACK");
      return { status: "NOT_FOUND" as const };
    }

    // ระงับ admin ไม่ได้ (รวมถึงตัวเอง)
    if (found.rows[0].role === "super_admin") {
      await client.query("ROLLBACK");
      return { status: "NOT_A_TEACHER" as const };
    }

    const updated = await client.query(
      `UPDATE users
       SET is_active = $2, updated_at = NOW()
       WHERE user_id = $1
       RETURNING user_id, username, email, is_active`,
      [data.userId, data.isActive],
    );

    // ห้องที่ยังรอผู้เล่นจะไม่มีใครกดเริ่มแล้ว จึงปิดไปเลย
    let closedRooms: string[] = [];
    let activeRooms: string[] = [];

    if (!data.isActive) {
      const closed = await client.query(
        `UPDATE rooms
         SET status = 'finished'
         WHERE host_id = $1 AND status = 'waiting'
         RETURNING room_code`,
        [data.userId],
      );
      closedRooms = closed.rows.map((row) => row.room_code);

      const active = await client.query(
        `SELECT room_code FROM rooms WHERE host_id = $1 AND status = 'in_progress'`,
        [data.userId],
      );
      activeRooms = active.rows.map((row) => row.room_code);
    }

    await client.query(
      `INSERT INTO admin_logs (admin_id, action, target_type, target_id, detail)
       VALUES ($1, $2, 'user', $3, $4)`,
      [
        data.adminId,
        data.isActive ? "unsuspend_user" : "suspend_user",
        data.userId,
        JSON.stringify({
          reason: data.reason,
          closed_rooms: closedRooms,
          ended_games: activeRooms,
        }),
      ],
    );

    await client.query("COMMIT");

    return {
      status: "SUCCESS" as const,
      user: updated.rows[0],
      closedRooms,
      activeRooms,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// ---------- ลบบัญชีถาวร ----------
// ลบห้อง ประวัติเกม และชุดคำถามของผู้ใช้ด้วย กู้คืนไม่ได้
export async function deleteUser(data: {
  adminId: string;
  userId: string;
  reason: string | null;
}) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const found = await client.query(
      `SELECT username, email, role FROM users WHERE user_id = $1 FOR UPDATE`,
      [data.userId],
    );
    const user = found.rows[0];

    if (!user) {
      await client.query("ROLLBACK");
      return { status: "NOT_FOUND" as const };
    }

    if (user.role === "super_admin") {
      await client.query("ROLLBACK");
      return { status: "IS_ADMIN" as const };
    }

    const rooms = await client.query(
      `SELECT room_code, status FROM rooms WHERE host_id = $1 FOR UPDATE`,
      [data.userId],
    );

    if (rooms.rows.some((room) => room.status === "in_progress")) {
      await client.query("ROLLBACK");
      return { status: "GAME_IN_PROGRESS" as const };
    }

    // ครูคนอื่นเคยเปิดห้องด้วยชุดของผู้ใช้นี้ ลบแล้วประวัติของเขาจะหาย จึงไม่ให้ลบ
    const shared = await client.query(
      `SELECT 1 FROM rooms r
       JOIN question_sets s ON s.set_id = r.set_id
       WHERE s.user_id = $1 AND r.host_id <> $1
       LIMIT 1`,
      [data.userId],
    );

    if (shared.rows.length > 0) {
      await client.query("ROLLBACK");
      return { status: "SETS_IN_USE" as const };
    }

    const images = await client.query(
      `SELECT q.image_url FROM questions q
       JOIN question_sets s ON s.set_id = q.set_id
       WHERE s.user_id = $1 AND q.image_url IS NOT NULL
       UNION ALL
       SELECT cover_url FROM question_sets
       WHERE user_id = $1 AND cover_url IS NOT NULL
       UNION ALL
       SELECT item->>'image_url' FROM homeworks, jsonb_array_elements(questions) AS item
       WHERE user_id = $1 AND item->>'image_url' IS NOT NULL`,
      [data.userId],
    );

    // ลำดับสำคัญ: session_players อ้าง room_players แบบไม่ลบตาม ต้องลบเกมก่อนห้อง
    await client.query(
      `DELETE FROM game_sessions
       WHERE room_id IN (SELECT room_id FROM rooms WHERE host_id = $1)`,
      [data.userId],
    );
    await client.query(`DELETE FROM rooms WHERE host_id = $1`, [data.userId]);
    // ชุดคำถาม คำถาม และรายการโปรดถูกลบตาม
    await client.query(`DELETE FROM users WHERE user_id = $1`, [data.userId]);

    await client.query(
      `INSERT INTO admin_logs (admin_id, action, target_type, target_id, detail)
       VALUES ($1, 'delete_user', 'user', $2, $3)`,
      [
        data.adminId,
        data.userId,
        JSON.stringify({
          reason: data.reason,
          username: user.username,
          email: user.email,
          role: user.role,
        }),
      ],
    );

    await client.query("COMMIT");
    await removeImagesIfUnused(images.rows.map((row) => row.image_url));

    return {
      status: "SUCCESS" as const,
      closedRooms: rooms.rows
        .filter((room) => room.status === "waiting")
        .map((room) => room.room_code as string),
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// ---------- ชุดคำถาม ----------
export async function listQuestionSets(
  search: string,
  filter: "all" | "public" | "blocked",
  page: number,
  limit: number,
) {
  const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
  const condition = {
    all: "TRUE",
    public: "s.is_public",
    blocked: "s.is_blocked",
  }[filter];
  const where = `${condition} AND (s.title ILIKE $1 OR u.username ILIKE $1)`;
  const from = `FROM question_sets s JOIN users u ON u.user_id = s.user_id`;

  const total = await pool.query(
    `SELECT COUNT(*)::int AS total ${from} WHERE ${where}`,
    [pattern],
  );

  const sets = await pool.query(
    `SELECT
       s.set_id, s.title, s.is_public, s.is_blocked, s.created_at,
       u.user_id, u.username,
       (SELECT COUNT(*)::int FROM questions q WHERE q.set_id = s.set_id)
         AS question_count
     ${from}
     WHERE ${where}
     ORDER BY s.set_id DESC
     LIMIT $2 OFFSET $3`,
    [pattern, limit, (page - 1) * limit],
  );

  return { total: total.rows[0].total as number, question_sets: sets.rows };
}

// admin เห็นเฉลยด้วย เพื่อตรวจเนื้อหา
export async function getQuestionSet(setId: string) {
  const set = await pool.query(
    `SELECT
       s.set_id, s.title, s.description, s.is_public, s.is_blocked,
       s.created_at, s.updated_at, u.user_id, u.username
     FROM question_sets s
     JOIN users u ON u.user_id = s.user_id
     WHERE s.set_id = $1`,
    [setId],
  );

  if (set.rows.length === 0) {
    return null;
  }

  const questions = await pool.query(
    `SELECT
       q.question_id,
       q.question_text,
       q.image_url,
       q.time_limit,
       COALESCE(
         json_agg(
           json_build_object(
             'option_key', qo.option_key,
             'option_text', qo.option_text,
             'is_correct', qo.is_correct
           )
           ORDER BY qo.option_key
         ) FILTER (WHERE qo.option_id IS NOT NULL),
         '[]'
       ) AS options
     FROM questions q
     LEFT JOIN question_options qo ON qo.question_id = q.question_id
     WHERE q.set_id = $1
     GROUP BY q.question_id
     ORDER BY q.question_id`,
    [setId],
  );

  return { ...set.rows[0], questions: questions.rows };
}

// ถอด: ปิดสาธารณะและล็อกไว้  ปลด: ครูเลือกเปิดสาธารณะใหม่เองได้
export async function setQuestionSetBlocked(data: {
  adminId: string;
  setId: string;
  isBlocked: boolean;
  reason: string | null;
}) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const result = await client.query(
      `UPDATE question_sets
       SET is_blocked = $2,
           is_public = CASE WHEN $2 THEN FALSE ELSE is_public END
       WHERE set_id = $1
       RETURNING set_id, title, is_public, is_blocked`,
      [data.setId, data.isBlocked],
    );

    if (result.rows.length === 0) {
      await client.query("ROLLBACK");
      return null;
    }

    await client.query(
      `INSERT INTO admin_logs (admin_id, action, target_type, target_id, detail)
       VALUES ($1, $2, 'question_set', $3, $4)`,
      [
        data.adminId,
        data.isBlocked ? "block_question_set" : "unblock_question_set",
        data.setId,
        JSON.stringify({ reason: data.reason }),
      ],
    );

    await client.query("COMMIT");

    return result.rows[0];
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// ---------- ห้องเกม ----------
export async function listRooms(
  search: string,
  status: "all" | "waiting" | "in_progress" | "finished",
  page: number,
  limit: number,
) {
  const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
  const where = `($1 = 'all' OR r.status = $1)
    AND (r.room_code ILIKE $2 OR u.username ILIKE $2)`;
  const from = `FROM rooms r JOIN users u ON u.user_id = r.host_id`;

  const total = await pool.query(
    `SELECT COUNT(*)::int AS total ${from} WHERE ${where}`,
    [status, pattern],
  );

  const rooms = await pool.query(
    `SELECT
       r.room_id, r.room_code, r.game_mode, r.status, r.created_at,
       u.user_id AS host_id, u.username AS host_name,
       (SELECT COUNT(*)::int FROM room_players p WHERE p.room_id = r.room_id)
         AS player_count,
       (SELECT COUNT(*)::int FROM room_players p
         WHERE p.room_id = r.room_id AND p.connection_status = 'connected')
         AS connected_count
     ${from}
     WHERE ${where}
     ORDER BY r.room_id DESC
     LIMIT $3 OFFSET $4`,
    [status, pattern, limit, (page - 1) * limit],
  );

  return { total: total.rows[0].total as number, rooms: rooms.rows };
}

export async function findRoom(roomCode: string) {
  const result = await pool.query(
    `SELECT room_id, host_id, status FROM rooms WHERE room_code = $1`,
    [roomCode],
  );

  return result.rows[0] as
    | { room_id: string; host_id: string; status: string }
    | undefined;
}

// ปิดห้องโดยไม่มีผลคะแนน (ใช้กับห้องรอผู้เล่น หรือห้องค้างที่ไม่มีเกมจริง)
export async function markRoomFinished(roomId: string, fromStatus: string) {
  const result = await pool.query(
    `UPDATE rooms SET status = 'finished' WHERE room_id = $1 AND status = $2`,
    [roomId, fromStatus],
  );

  return result.rowCount === 1;
}

export async function logAdminAction(
  adminId: string,
  action: string,
  targetType: string,
  targetId: string,
  detail: object,
) {
  await pool.query(
    `INSERT INTO admin_logs (admin_id, action, target_type, target_id, detail)
     VALUES ($1, $2, $3, $4, $5)`,
    [adminId, action, targetType, targetId, JSON.stringify(detail)],
  );
}

// ---------- ภาพรวมระบบ ----------
export async function getStats() {
  const teachers = await pool.query(
    `SELECT
       COUNT(*)::int AS total,
       COUNT(*) FILTER (WHERE NOT is_active)::int AS suspended,
       COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')::int AS new_last_7_days
     FROM users
     WHERE role IN ('teacher', 'student')`,
  );

  const questionSets = await pool.query(
    `SELECT
       COUNT(*)::int AS total,
       COUNT(*) FILTER (WHERE is_public)::int AS public,
       COUNT(*) FILTER (WHERE is_blocked)::int AS blocked
     FROM question_sets`,
  );

  const rooms = await pool.query(
    `SELECT
       COUNT(*)::int AS total,
       COUNT(*) FILTER (WHERE status = 'waiting')::int AS waiting,
       COUNT(*) FILTER (WHERE status = 'in_progress')::int AS in_progress,
       COUNT(*) FILTER (WHERE status = 'finished')::int AS finished
     FROM rooms`,
  );

  // นับตามวันของเวลาไทย วันที่ไม่มีเกมได้ 0
  const gamesPerDay = await pool.query(
    `SELECT
       TO_CHAR(d.day, 'YYYY-MM-DD') AS date,
       COUNT(gs.session_id)::int AS games
     FROM generate_series(
       (NOW() AT TIME ZONE 'Asia/Bangkok')::date - 6,
       (NOW() AT TIME ZONE 'Asia/Bangkok')::date,
       INTERVAL '1 day'
     ) AS d(day)
     LEFT JOIN game_sessions gs
       ON (gs.started_at AT TIME ZONE 'Asia/Bangkok')::date = d.day::date
     GROUP BY d.day
     ORDER BY d.day`,
  );

  const gamesByMode = await pool.query(
    `SELECT r.game_mode, COUNT(*)::int AS games
     FROM game_sessions gs
     JOIN rooms r ON r.room_id = gs.room_id
     GROUP BY r.game_mode
     ORDER BY games DESC, r.game_mode`,
  );

  return {
    teachers: teachers.rows[0],
    question_sets: questionSets.rows[0],
    rooms: rooms.rows[0],
    games_last_7_days: gamesPerDay.rows,
    games_by_mode: gamesByMode.rows,
  };
}
