import { Router } from "express";
import {
  createQuestionSetController,
  getAllQuestionSetsController,
  getQuestionSetByIdController,
} from "../controllers/question-set.controller";
import { authenticateToken } from "../middlewares/auth.middleware";
import {
  searchPublicQuestionSetsController,
  copyQuestionSetController,
  getFavoriteSetsController,
  setFavoriteController,
} from "../controllers/question-set.controller";
import { updateQuestionSetController } from "../controllers/question-set.controller";
import { deleteQuestionSetController } from "../controllers/question-set.controller";

const router = Router();

// Create Question Set
router.post("/", authenticateToken, createQuestionSetController);

// Get All Question Sets
router.get("/", authenticateToken, getAllQuestionSetsController);
// ค้นหาชุดสาธารณะ (ต้องอยู่ก่อน /:id)
router.get("/public", authenticateToken, searchPublicQuestionSetsController);
// รายการโปรด (/favorites ต้องอยู่ก่อน /:id)
router.get("/favorites", authenticateToken, getFavoriteSetsController);
router.put("/:id/favorite", authenticateToken, setFavoriteController);
router.delete("/:id/favorite", authenticateToken, setFavoriteController);
// คัดลอกมาเป็นของตัวเอง
router.post("/:id/copy", authenticateToken, copyQuestionSetController);

// Get Question Set by ID
router.get("/:id", authenticateToken, getQuestionSetByIdController);

// Update Question Set
router.put("/:id", authenticateToken, updateQuestionSetController);

// Delete Question Set
router.delete("/:id", authenticateToken, deleteQuestionSetController);

export default router;
