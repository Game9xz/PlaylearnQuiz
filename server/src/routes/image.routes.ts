import express, { NextFunction, Response, Router } from "express";
import { authenticateToken, AuthRequest } from "../middlewares/auth.middleware";
import { setQuestionImage } from "../services/image.service";
import { removeImagesIfUnused, saveImage } from "../images/image.storage";

// PUT    body = ตัวไฟล์รูปตรงๆ (Content-Type: image/jpeg | image/png | image/webp) ไม่เกิน 2 MB
// DELETE เอารูปออก
const router = Router();
const PATH = "/:id/questions/:questionId/image";

const validId = (value: unknown): value is string =>
  typeof value === "string" && /^[1-9]\d*$/.test(value);

async function change(req: AuthRequest, res: Response) {
  const { id, questionId } = req.params;

  if (!validId(id) || !validId(questionId)) {
    return res.status(400).json({ message: "Invalid ID" });
  }

  const userId = req.user?.userId;

  if (!userId) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  try {
    let imageUrl: string | null = null;

    if (req.method === "PUT") {
      imageUrl = Buffer.isBuffer(req.body) ? await saveImage(req.body) : null;

      if (!imageUrl) {
        return res
          .status(400)
          .json({ message: "Image must be a JPG, PNG or WebP file" });
      }
    }

    if (!(await setQuestionImage(id, questionId, userId, imageUrl))) {
      await removeImagesIfUnused([imageUrl]);
      return res.status(404).json({ message: "Question not found" });
    }

    return res.status(200).json({ image_url: imageUrl });
  } catch (error) {
    console.error("Question image error:", error);
    return res.status(500).json({ message: "Internal server error" });
  }
}

const readImage = express.raw({
  type: ["image/jpeg", "image/png", "image/webp"],
  limit: "2mb",
});

router.put(PATH, authenticateToken, readImage, change);
router.delete(PATH, authenticateToken, change);

router.use(
  (error: any, req: AuthRequest, res: Response, next: NextFunction) => {
    if (error?.type === "entity.too.large") {
      return res.status(413).json({ message: "Image must be 2 MB or smaller" });
    }
    next(error);
  },
);

export default router;
