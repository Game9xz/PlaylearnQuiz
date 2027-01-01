import { NextFunction, Request, Response, Router } from "express";
import { z } from "zod";
import { authenticateToken, AuthRequest } from "../middlewares/auth.middleware";
import { homeworkLimiter, joinLimiter } from "../config/security";
import { buildHomeworkWorkbook } from "../export/excel-homework";
import * as homework from "../services/homework.service";

const router = Router();

const createSchema = z.object({
  set_id: z.coerce.string().regex(/^[1-9]\d{0,17}$/),
  title: z.string().trim().min(1).max(100),
  due_at: z.coerce.date(),
  allow_retake: z.boolean().default(false),
  show_answer: z.boolean().default(true),
});
const token = z.string().regex(/^[a-f0-9]{48}$/);
const startSchema = z.object({
  name: z.string().trim().min(1).max(30).optional(),
  token: token.optional(),
  retake: z.boolean().optional(),
});
const answerSchema = z.object({
  token,
  index: z.number().int().min(0),
  selected: z.enum(["A", "B", "C", "D"]).nullable(),
});

const ERRORS = {
  NOT_FOUND: [404, "Homework not found"],
  SET_NOT_FOUND: [404, "Question set not found"],
  BLOCKED: [403, "This question set was blocked by an admin"],
  NO_QUESTIONS: [400, "Question set has no questions"],
  CLOSED: [409, "Homework is closed"],
  NAME_REQUIRED: [400, "Name is required"],
  NAME_TAKEN: [409, "This name is already used in this homework"],
  FULL: [409, "Homework is full"],
  NO_RETAKE: [409, "Retake is not allowed"],
  STALE: [409, "This question was already answered"],
} as const;

const fail = (res: Response, status: keyof typeof ERRORS) =>
  res.status(ERRORS[status][0]).json({ message: ERRORS[status][1] });

const handle =
  (work: (req: AuthRequest, res: Response) => Promise<unknown>) =>
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await work(req, res);
    } catch (error) {
      console.error("Homework error:", error);
      res.status(500).json({ message: "Internal server error" });
    }
  };

// ---------- นักเรียน (ไม่ต้อง login) ----------
const codeOf = (req: Request) => {
  const code = String(req.params.code).toUpperCase();
  return /^[A-Z0-9]{6}$/.test(code) ? code : null;
};

router.get(
  "/play/:code",
  homeworkLimiter,
  handle(async (req, res) => {
    const code = codeOf(req);
    const found = code && (await homework.getPublicHomework(code));
    return found ? res.json(found) : fail(res, "NOT_FOUND");
  }),
);

router.post(
  "/play/:code/start",
  joinLimiter,
  handle(async (req, res) => {
    const code = codeOf(req);
    const body = startSchema.safeParse(req.body);
    if (!code) return fail(res, "NOT_FOUND");
    if (!body.success) return res.status(400).json({ message: "Invalid input" });

    const result = await homework.startAttempt(code, body.data);
    if (result.status !== "SUCCESS") return fail(res, result.status);
    return res.json({ token: result.token, state: result.state });
  }),
);

router.post(
  "/play/:code/question",
  homeworkLimiter,
  handle(async (req, res) => {
    const code = codeOf(req);
    const body = z.object({ token }).safeParse(req.body);
    if (!code) return fail(res, "NOT_FOUND");
    if (!body.success) return res.status(400).json({ message: "Invalid input" });

    const result = await homework.nextQuestion(code, body.data.token);
    if (result.status !== "SUCCESS") return fail(res, result.status);
    const { status, ...data } = result;
    return res.json(data);
  }),
);

router.post(
  "/play/:code/answer",
  homeworkLimiter,
  handle(async (req, res) => {
    const code = codeOf(req);
    const body = answerSchema.safeParse(req.body);
    if (!code) return fail(res, "NOT_FOUND");
    if (!body.success) return res.status(400).json({ message: "Invalid input" });

    const { token: key, index, selected } = body.data;
    const result = await homework.answerQuestion(code, key, index, selected);
    if (result.status !== "SUCCESS") return fail(res, result.status);
    const { status, ...data } = result;
    return res.json(data);
  }),
);

// ---------- ครู ----------
const idOf = (req: Request) => {
  const id = String(req.params.id);
  return /^[1-9]\d{0,17}$/.test(id) ? id : null;
};

router.post(
  "/",
  authenticateToken,
  handle(async (req, res) => {
    const body = createSchema.safeParse(req.body);
    if (!body.success) return res.status(400).json({ message: "Invalid input" });

    const { set_id, title, due_at, allow_retake, show_answer } = body.data;
    const ahead = due_at.getTime() - Date.now();
    if (ahead <= 0 || ahead > 366 * 24 * 60 * 60 * 1000) {
      return res.status(400).json({ message: "Due date must be within one year from now" });
    }

    const result = await homework.createHomework(req.user!.userId, {
      setId: set_id,
      title,
      dueAt: due_at,
      allowRetake: allow_retake,
      showAnswer: show_answer,
    });
    if (result.status !== "SUCCESS") return fail(res, result.status);
    return res.status(201).json(result.homework);
  }),
);

router.get(
  "/",
  authenticateToken,
  handle(async (req, res) =>
    res.json({ homeworks: await homework.listHomeworks(req.user!.userId) }),
  ),
);

router.get(
  ["/:id", "/:id/export"],
  authenticateToken,
  handle(async (req, res) => {
    const id = idOf(req);
    const report = id && (await homework.getHomeworkReport(req.user!.userId, id));
    if (!report) return fail(res, "NOT_FOUND");

    if (!req.path.endsWith("/export")) return res.json(report);

    const buffer = await buildHomeworkWorkbook(report).xlsx.writeBuffer();
    res.attachment(`playlearn-homework-${report.homework.code}.xlsx`);
    return res.send(Buffer.from(buffer));
  }),
);

router.delete(
  "/:id",
  authenticateToken,
  handle(async (req, res) => {
    const id = idOf(req);
    const deleted = id && (await homework.deleteHomework(req.user!.userId, id));
    return deleted ? res.json({ message: "Homework deleted" }) : fail(res, "NOT_FOUND");
  }),
);

export default router;
