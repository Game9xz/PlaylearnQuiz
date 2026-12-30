import express, { NextFunction, Response, Router } from "express";
import { authenticateToken, AuthRequest } from "../middlewares/auth.middleware";
import { buildTemplate, parseQuestions } from "./import.parser";
import { importQuestions } from "./import.service";

// ต่อใต้ /api/question-sets ก่อน questionSetRoutes ไม่อย่างนั้น /import-template จะถูกอ่านเป็น id
// GET  /import-template  ไฟล์ Excel เปล่าให้ครูกรอก
// POST /:id/import       body = ตัวไฟล์ .xlsx หรือ .csv ตรงๆ ไม่เกิน 1 MB
const router = Router();

router.get("/import-template", authenticateToken, async (req, res) => {
  try {
    const buffer = await buildTemplate();

    res.attachment("playlearn-questions.xlsx");
    res.send(Buffer.from(buffer));
  } catch (error) {
    console.error("Import template error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
});

router.post(
  "/:id/import",
  authenticateToken,
  // Browser แจ้งชนิดของไฟล์ CSV ไม่ตรงกัน จึงรับทุกชนิดแล้วดูจากเนื้อไฟล์
  express.raw({ type: () => true, limit: "1mb" }),
  async (req: AuthRequest, res: Response) => {
    const setId = req.params.id;

    if (typeof setId !== "string" || !/^[1-9]\d*$/.test(setId)) {
      return res.status(400).json({ message: "Invalid question set ID" });
    }

    const userId = req.user?.userId;

    if (!userId) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({ message: "ไม่ได้แนบไฟล์" });
    }

    try {
      const parsed = await parseQuestions(req.body);

      if (!("questions" in parsed)) {
        return res.status(400).json(parsed);
      }

      if (!(await importQuestions(setId, userId, parsed.questions))) {
        return res.status(404).json({ message: "Question set not found" });
      }

      return res.status(201).json({ imported: parsed.questions.length });
    } catch (error) {
      console.error("Import questions error:", error);
      return res.status(500).json({ message: "Internal server error" });
    }
  },
);

router.use(
  (error: any, req: AuthRequest, res: Response, next: NextFunction) => {
    if (error?.type === "entity.too.large") {
      return res.status(413).json({ message: "ไฟล์ต้องไม่เกิน 1 MB" });
    }
    next(error);
  },
);

export default router;
