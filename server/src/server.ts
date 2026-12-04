import dotenv from "dotenv";
dotenv.config();

import { createServer } from "http";
import { Server } from "socket.io";
import app from "./app";
import { pool } from "./config/database";

const PORT = process.env.PORT || 5000;

// สร้าง HTTP Server จาก Express
const httpServer = createServer(app);

// สร้าง Socket.IO Server
const io = new Server(httpServer, {
  cors: {
    origin: "*",
    methods: ["GET", "POST", "PATCH"],
  },
});

// เมื่อมี Client เชื่อมต่อ
io.on("connection", (socket) => {
  console.log("Client connected:", socket.id);

  socket.on("disconnect", () => {
    console.log("Client disconnected:", socket.id);
  });
});

async function startServer() {
  try {
    await pool.query("SELECT NOW()");

    console.log("PostgreSQL connected successfully!");

    // ใช้ httpServer.listen แทน app.listen
    httpServer.listen(PORT, () => {
      console.log(`🚀 PlayLearn API running on http://localhost:${PORT}`);
      console.log("🔌 Socket.IO server is ready!");
    });
  } catch (error) {
    console.error("Failed to connect to PostgreSQL:", error);
    process.exit(1);
  }
}

startServer();
