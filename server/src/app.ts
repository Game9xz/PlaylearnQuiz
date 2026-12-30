import express from "express";
import cors from "cors";
import authRoutes from "./routes/auth.routes";
import questionSetRoutes from "./routes/question-set.routes";
import questionRoutes from "./routes/question.routes";
import roomRoutes from "./routes/room.routes";
import adminRoutes from "./admin/admin.routes";
import exportRoutes from "./export/export.routes";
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
app.use("/api/question-sets", questionSetRoutes);
app.use("/api/question-sets", questionRoutes);
app.use("/api/rooms", exportRoutes);
app.use("/api/rooms", roomRoutes);
app.use("/api/admin", adminRoutes);

app.get("/", (req, res) => {
  res.json({
    message: "Welcome to PlayLearn API",
    status: "running",
  });
});

export default app;
