import { createHash, randomBytes, randomInt } from "crypto";
import type { PoolClient } from "pg";
import { pool } from "../config/database";
import { removeImagesIfUnused } from "../images/image.storage";

// การบ้าน: ครูสั่งจากชุดคำถาม นักเรียนเข้าทำด้วยรหัสโดยไม่ต้อง login
// server จับเวลาและตรวจคำตอบเอง เฉลยจึงไม่ถูกส่งไปก่อนตอบ

const GRACE_MS = 1500; // เผื่อเวลาส่งผ่านเครือข่าย
const MAX_PLAYERS = 300;
const MAX_ATTEMPTS = 20;
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

interface Snapshot {
  question_id: string;
  question_text: string;
  image_url: string | null;
  time_limit: number;
  options: { option_key: string; option_text: string }[];
  correct_option_key: string;
}

interface Answer {
  selected: string | null;
  correct: boolean;
  ms: number | null;
}

interface Homework {
  homework_id: string;
  code: string;
  title: string;
  due_at: Date;
  allow_retake: boolean;
  show_answer: boolean;
  questions: Snapshot[];
  closed: boolean;
}

interface Attempt {
  attempt_id: string;
  player_name: string;
  token_hash: string;
  attempt_no: number;
  answers: Answer[];
  correct_count: number;
  served_ms: number | null;
  started_at: Date;
  finished_at: Date | null;
}

const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

const newCode = () =>
  Array.from({ length: 6 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");

// ---------- ครู ----------

export async function createHomework(
  userId: string,
  data: {
    setId: string;
    title: string;
    dueAt: Date;
    allowRetake: boolean;
    showAnswer: boolean;
  },
) {
  const set = await pool.query(
    `SELECT is_blocked FROM question_sets
     WHERE set_id = $1 AND (user_id = $2 OR is_public)`,
    [data.setId, userId],
  );

  if (!set.rows[0]) return { status: "SET_NOT_FOUND" as const };
  if (set.rows[0].is_blocked) return { status: "BLOCKED" as const };

  const questions = await pool.query(
    `SELECT
       q.question_id,
       q.question_text,
       q.image_url,
       q.time_limit,
       json_agg(
         json_build_object('option_key', o.option_key, 'option_text', o.option_text)
         ORDER BY o.option_key
       ) AS options,
       MIN(o.option_key::text) FILTER (WHERE o.is_correct) AS correct_option_key
     FROM questions q
     JOIN question_options o ON o.question_id = q.question_id
     WHERE q.set_id = $1
     GROUP BY q.question_id
     ORDER BY q.question_id`,
    [data.setId],
  );

  if (questions.rows.length === 0) return { status: "NO_QUESTIONS" as const };

  // รหัสสุ่มชนกันได้ ลองใหม่
  for (let attempt = 0; attempt < 5; attempt++) {
    const result = await pool.query(
      `INSERT INTO homeworks
         (user_id, set_id, code, title, due_at, allow_retake, show_answer, questions)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (code) DO NOTHING
       RETURNING homework_id, code`,
      [
        userId,
        data.setId,
        newCode(),
        data.title,
        data.dueAt,
        data.allowRetake,
        data.showAnswer,
        JSON.stringify(questions.rows),
      ],
    );

    if (result.rows[0]) {
      return { status: "SUCCESS" as const, homework: result.rows[0] };
    }
  }

  throw new Error("Cannot create a unique homework code");
}

export async function listHomeworks(userId: string) {
  const result = await pool.query(
    `SELECT
       h.homework_id, h.code, h.title, h.due_at, h.created_at,
       jsonb_array_length(h.questions) AS total_questions,
       (SELECT COUNT(DISTINCT LOWER(a.player_name))::int
          FROM homework_attempts a
         WHERE a.homework_id = h.homework_id) AS total_players
     FROM homeworks h
     WHERE h.user_id = $1
     ORDER BY h.created_at DESC`,
    [userId],
  );

  return result.rows;
}

// ผลของนักเรียนแต่ละคนใช้รอบที่ดีที่สุด (รอบที่ทำจบก่อนรอบที่ค้างอยู่)
export async function getHomeworkReport(userId: string, homeworkId: string) {
  const found = await pool.query(
    `SELECT h.homework_id, h.code, h.title, h.due_at, h.created_at,
       h.allow_retake, h.show_answer, h.questions, s.title AS set_title
     FROM homeworks h
     LEFT JOIN question_sets s ON s.set_id = h.set_id
     WHERE h.homework_id = $1 AND h.user_id = $2`,
    [homeworkId, userId],
  );
  const homework = found.rows[0];

  if (!homework) return null;

  const attempts = await pool.query(
    `SELECT player_name, attempt_no, answers, correct_count, started_at, finished_at
     FROM homework_attempts
     WHERE homework_id = $1
     ORDER BY (finished_at IS NULL), correct_count DESC, attempt_no`,
    [homeworkId],
  );

  const best = new Map<string, (typeof attempts.rows)[number]>();
  const count = new Map<string, number>();

  for (const row of attempts.rows) {
    const key = row.player_name.toLowerCase();
    if (!best.has(key)) best.set(key, row);
    count.set(key, (count.get(key) ?? 0) + 1);
  }

  const questions = homework.questions as Snapshot[];
  const players = [...best.entries()]
    .map(([key, row]) => ({
      name: row.player_name as string,
      correct: row.correct_count as number,
      answers: row.answers as Answer[],
      finished: Boolean(row.finished_at),
      attempts: count.get(key)!,
      duration_seconds: row.finished_at
        ? Math.round((row.finished_at - row.started_at) / 1000)
        : null,
      submitted_at: row.finished_at as Date | null,
    }))
    .sort((a, b) => b.correct - a.correct || a.name.localeCompare(b.name, "th"));

  return {
    homework: {
      homework_id: homework.homework_id,
      code: homework.code,
      title: homework.title,
      set_title: homework.set_title as string | null,
      due_at: homework.due_at as Date,
      created_at: homework.created_at as Date,
      allow_retake: homework.allow_retake,
      show_answer: homework.show_answer,
    },
    players,
    questions: questions.map((question, index) => {
      const answered = players.filter((player) => player.answers[index]);

      return {
        question_text: question.question_text,
        correct_text: question.options.find(
          (option) => option.option_key === question.correct_option_key,
        )?.option_text,
        answered: answered.length,
        correct: answered.filter((player) => player.answers[index].correct).length,
      };
    }),
  };
}

export type HomeworkReport = NonNullable<
  Awaited<ReturnType<typeof getHomeworkReport>>
>;

export async function deleteHomework(userId: string, homeworkId: string) {
  const result = await pool.query(
    `DELETE FROM homeworks
     WHERE homework_id = $1 AND user_id = $2
     RETURNING questions`,
    [homeworkId, userId],
  );

  if (!result.rows[0]) return false;

  await removeImagesIfUnused(
    (result.rows[0].questions as Snapshot[]).map((q) => q.image_url),
  );
  return true;
}

// ---------- นักเรียน ----------

// ปิดรับ = หมดเขต หรือชุดคำถามถูกแอดมินถอด
async function findByCode(db: PoolClient | typeof pool, code: string) {
  const result = await db.query(
    `SELECT h.homework_id, h.code, h.title, h.due_at, h.allow_retake,
       h.show_answer, h.questions,
       (h.due_at <= NOW() OR COALESCE(s.is_blocked, FALSE)) AS closed
     FROM homeworks h
     LEFT JOIN question_sets s ON s.set_id = h.set_id
     WHERE h.code = $1`,
    [code],
  );

  return (result.rows[0] ?? null) as Homework | null;
}

export async function getPublicHomework(code: string) {
  const homework = await findByCode(pool, code);

  return (
    homework && {
      title: homework.title,
      due_at: homework.due_at,
      total: homework.questions.length,
      allow_retake: homework.allow_retake,
      closed: homework.closed,
    }
  );
}

const ATTEMPT_COLUMNS = `attempt_id, player_name, token_hash, attempt_no, answers,
  correct_count, started_at, finished_at,
  (EXTRACT(EPOCH FROM (NOW() - served_at)) * 1000)::int AS served_ms`;

// รอบล่าสุดของ token นี้ ล็อกแถวไว้กันส่งคำตอบซ้อนกัน
async function findAttempt(client: PoolClient, homeworkId: string, token: string) {
  const result = await client.query(
    `SELECT ${ATTEMPT_COLUMNS}
     FROM homework_attempts
     WHERE homework_id = $1 AND token_hash = $2
     ORDER BY attempt_no DESC
     LIMIT 1
     FOR UPDATE`,
    [homeworkId, hashToken(token)],
  );

  return (result.rows[0] ?? null) as Attempt | null;
}

async function describe(client: PoolClient, homework: Homework, attempt: Attempt) {
  const best = await client.query(
    `SELECT MAX(correct_count)::int AS best
     FROM homework_attempts
     WHERE homework_id = $1 AND token_hash = $2`,
    [homework.homework_id, attempt.token_hash],
  );
  const done = Boolean(attempt.finished_at) || homework.closed;

  return {
    name: attempt.player_name,
    total: homework.questions.length,
    index: attempt.answers.length,
    score: attempt.correct_count,
    best: best.rows[0].best as number,
    done,
    closed: homework.closed,
    can_retake:
      done &&
      !homework.closed &&
      homework.allow_retake &&
      attempt.attempt_no < MAX_ATTEMPTS,
  };
}

async function transaction<T>(work: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// เริ่มทำ ทำต่อ (มี token) หรือทำรอบใหม่ (retake)
export async function startAttempt(
  code: string,
  data: { name?: string; token?: string; retake?: boolean },
) {
  try {
    return await transaction(async (client) => {
      const homework = await findByCode(client, code);
      if (!homework) return { status: "NOT_FOUND" as const };

      let token = data.token;
      let attempt = token
        ? await findAttempt(client, homework.homework_id, token)
        : null;

      const insert = async (name: string, hash: string, attemptNo: number) => {
        const result = await client.query(
          `INSERT INTO homework_attempts (homework_id, player_name, token_hash, attempt_no)
           VALUES ($1, $2, $3, $4)
           RETURNING ${ATTEMPT_COLUMNS}`,
          [homework.homework_id, name, hash, attemptNo],
        );
        return result.rows[0] as Attempt;
      };

      if (!attempt) {
        if (homework.closed) return { status: "CLOSED" as const };
        if (!data.name) return { status: "NAME_REQUIRED" as const };

        const players = await client.query(
          `SELECT
             COUNT(DISTINCT token_hash)::int AS total,
             COALESCE(BOOL_OR(LOWER(player_name) = LOWER($2)), FALSE) AS taken
           FROM homework_attempts
           WHERE homework_id = $1`,
          [homework.homework_id, data.name],
        );

        if (players.rows[0].taken) return { status: "NAME_TAKEN" as const };
        if (players.rows[0].total >= MAX_PLAYERS) return { status: "FULL" as const };

        token = randomBytes(24).toString("hex");
        attempt = await insert(data.name, hashToken(token), 1);
      } else if (data.retake && attempt.finished_at) {
        if (homework.closed) return { status: "CLOSED" as const };
        if (!homework.allow_retake || attempt.attempt_no >= MAX_ATTEMPTS) {
          return { status: "NO_RETAKE" as const };
        }
        attempt = await insert(
          attempt.player_name,
          attempt.token_hash,
          attempt.attempt_no + 1,
        );
      }

      return {
        status: "SUCCESS" as const,
        token: token!,
        state: await describe(client, homework, attempt),
      };
    });
  } catch (error) {
    // สองเครื่องใช้ชื่อเดียวกันกดพร้อมกัน
    if ((error as { code?: string }).code === "23505") {
      return { status: "NAME_TAKEN" as const };
    }
    throw error;
  }
}

// บันทึกคำตอบของข้อปัจจุบันแล้วเลื่อนไปข้อถัดไป
async function record(
  client: PoolClient,
  homework: Homework,
  attempt: Attempt,
  answer: Answer,
) {
  attempt.answers.push(answer);
  if (answer.correct) attempt.correct_count++;
  attempt.served_ms = null;
  if (attempt.answers.length >= homework.questions.length) {
    attempt.finished_at = new Date();
  }

  await client.query(
    `UPDATE homework_attempts
     SET answers = $2, correct_count = $3, served_at = NULL,
       finished_at = CASE WHEN $4 THEN NOW() END
     WHERE attempt_id = $1`,
    [
      attempt.attempt_id,
      JSON.stringify(attempt.answers),
      attempt.correct_count,
      Boolean(attempt.finished_at),
    ],
  );
}

export async function nextQuestion(code: string, token: string) {
  return transaction(async (client) => {
    const homework = await findByCode(client, code);
    const attempt = homework
      ? await findAttempt(client, homework.homework_id, token)
      : null;
    if (!homework || !attempt) return { status: "NOT_FOUND" as const };

    // ข้อที่เปิดค้างจนหมดเวลา (ปิดหน้าไป) นับว่าไม่ได้ตอบ
    const current = () => homework.questions[attempt.answers.length];
    if (
      !attempt.finished_at &&
      !homework.closed &&
      attempt.served_ms !== null &&
      attempt.served_ms >= current().time_limit * 1000
    ) {
      await record(client, homework, attempt, {
        selected: null,
        correct: false,
        ms: null,
      });
    }

    const state = await describe(client, homework, attempt);
    if (state.done) return { status: "SUCCESS" as const, state };

    const { correct_option_key, question_id, ...question } = current();
    if (attempt.served_ms === null) {
      await client.query(
        `UPDATE homework_attempts SET served_at = NOW() WHERE attempt_id = $1`,
        [attempt.attempt_id],
      );
    }

    return {
      status: "SUCCESS" as const,
      state,
      question,
      remaining_ms: question.time_limit * 1000 - (attempt.served_ms ?? 0),
    };
  });
}

export async function answerQuestion(
  code: string,
  token: string,
  index: number,
  selected: string | null,
) {
  return transaction(async (client) => {
    const homework = await findByCode(client, code);
    const attempt = homework
      ? await findAttempt(client, homework.homework_id, token)
      : null;
    if (!homework || !attempt) return { status: "NOT_FOUND" as const };
    if (homework.closed) return { status: "CLOSED" as const };

    // ตอบข้อที่ผ่านไปแล้ว (กดซ้ำ หรือเปิดสองแท็บ)
    if (
      attempt.finished_at ||
      attempt.served_ms === null ||
      index !== attempt.answers.length
    ) {
      return { status: "STALE" as const };
    }

    const question = homework.questions[index];
    const late = attempt.served_ms > question.time_limit * 1000 + GRACE_MS;
    const choice = late ? null : selected;
    const correct = choice === question.correct_option_key;

    await record(client, homework, attempt, {
      selected: choice,
      correct,
      ms: late ? null : attempt.served_ms,
    });

    return {
      status: "SUCCESS" as const,
      correct,
      timed_out: choice === null,
      correct_option_key:
        !correct && homework.show_answer ? question.correct_option_key : undefined,
      state: await describe(client, homework, attempt),
    };
  });
}
