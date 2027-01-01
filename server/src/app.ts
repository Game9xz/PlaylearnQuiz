import express from "express";
import cors from "cors";
import authRoutes from "./auth/auth.routes";
import questionSetRoutes from "./routes/question-set.routes";
import questionRoutes from "./routes/question.routes";
import roomRoutes from "./routes/room.routes";
import adminRoutes from "./admin/admin.routes";
import exportRoutes from "./routes/export.routes";
import importRoutes from "./import/import.routes";
import imageRoutes from "./routes/image.routes";
import homeworkRoutes from "./routes/homework.routes";
import { UPLOAD_DIR } from "./images/image.storage";
import { corsOrigin } from "./config/security";

const app = express();

// เมื่ออยู่หลัง Reverse Proxy ต้องตั้ง TRUST_PROXY เพื่อให้เห็น IP จริงของผู้ใช้
if (process.env.TRUST_PROXY) {
  app.set("trust proxy", Number(process.env.TRUST_PROXY));
}

app.use(cors({ origin: corsOrigin }));
app.use(express.json());

// Routes
app.use("/api/auth", authRoutes);
app.use("/api/question-sets", importRoutes);
app.use("/api/question-sets", questionSetRoutes);
app.use("/api/question-sets", questionRoutes);
app.use("/api/question-sets", imageRoutes);
// ไฟล์รูปเปิดได้โดยไม่ต้อง login เพราะนักเรียนไม่มีบัญชี (ชื่อไฟล์สุ่ม เดาไม่ได้)
app.use(
  "/uploads",
  express.static(UPLOAD_DIR, {
    immutable: true,
    maxAge: "1y",
    setHeaders: (res) => res.setHeader("X-Content-Type-Options", "nosniff"),
  }),
);
app.use("/api/rooms", exportRoutes);
app.use("/api/rooms", roomRoutes);
app.use("/api/homework", homeworkRoutes);
app.use("/api/admin", adminRoutes);

app.get("/", (req, res) => {
  res.json({
    message: "Welcome to PlayLearn API",
    status: "running",
  });
});

export default app;
