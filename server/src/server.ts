import dotenv from "dotenv";
dotenv.config();

import { createServer } from "http";
import { Server } from "socket.io";
import app from "./app";
import { pool } from "./config/database";
import { createHash } from "crypto";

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

  // ผู้เล่นขอเข้าห้องผ่าน Socket.IO
  socket.on("join-room", async (data) => {
    try {
      const { roomCode, roomPlayerId, sessionToken } = data ?? {};

      // ตรวจสอบข้อมูลเบื้องต้น
      if (
        typeof roomCode !== "string" ||
        !/^[A-Z0-9]{8}$/.test(roomCode) ||
        (typeof roomPlayerId !== "string" && typeof roomPlayerId !== "number")
      ) {
        socket.emit("join-room-error", {
          message: "Invalid room information",
        });
        return;
      }

      if (!/^[1-9]\d*$/.test(String(roomPlayerId))) {
        socket.emit("join-room-error", {
          message: "Invalid Player ID",
        });
        return;
      }

      if (
        typeof sessionToken !== "string" ||
        !/^[a-f0-9]{64}$/i.test(sessionToken)
      ) {
        socket.emit("join-room-error", {
          message: "Invalid session token",
        });
        return;
      }

      const sessionTokenHash = createHash("sha256")
        .update(sessionToken)
        .digest("hex");

      // ตรวจสอบว่าผู้เล่นอยู่ในห้องจริงและยัง Connected
      const result = await pool.query(
        `SELECT
     rp.room_player_id,
     rp.player_name,
     rp.room_id,
     r.room_code,
     r.status,
     rp.connection_status
   FROM room_players rp
   JOIN rooms r ON r.room_id = rp.room_id
   WHERE r.room_code = $1
     AND rp.room_player_id = $2
     AND rp.session_token_hash = $3`,
        [roomCode, String(roomPlayerId), sessionTokenHash],
      );
      console.log("Room Code:", roomCode);
      console.log("Room Player ID:", roomPlayerId);
      console.log("Query Result:", result.rows);
      if (result.rows.length === 0) {
        socket.emit("join-room-error", {
          message: "Player not found or disconnected",
        });
        return;
      }

      const player = result.rows[0];
      // ตรวจสอบสถานะก่อนเปลี่ยนกลับเป็น connected
      const wasDisconnected = player.connection_status === "disconnected";
      // ยังไม่อนุญาตให้เข้าห้องที่จบเกมแล้ว
      if (player.status === "finished") {
        socket.emit("join-room-error", {
          message: "This room has already finished",
        });
        return;
      }
      // อัปเดตสถานะผู้เล่น
      await pool.query(
        `UPDATE room_players
        SET connection_status = 'connected'
        WHERE room_player_id = $1
          AND room_id = $2`,
        [player.room_player_id, player.room_id],
      );

      // แยก Socket Room ตาม Room Code
      const socketRoom = `room:${roomCode}`;

      await socket.join(socketRoom);
      socket.data.roomPlayerId = String(player.room_player_id);
      socket.data.roomId = String(player.room_id);
      socket.data.roomCode = roomCode;
      socket.data.sessionTokenHash = sessionTokenHash;
      // ดึงรายชื่อผู้เล่นปัจจุบัน
      const playersResult = await pool.query(
        `SELECT
           room_player_id,
           player_name,
           connection_status
         FROM room_players
         WHERE room_id = $1
         ORDER BY joined_at ASC`,
        [player.room_id],
      );

      // Broadcast รายชื่อผู้เล่นล่าสุดให้ทุกคนในห้อง
      io.to(socketRoom).emit("player-list-updated", {
        players: playersResult.rows,
      });

      // ส่งข้อมูลกลับไปยังผู้เล่นที่เพิ่งเข้ามา
      socket.emit("room-joined", {
        message: "Joined room successfully",
        room_code: roomCode,
        player,
        players: playersResult.rows,
      });

      // แจ้งผู้เล่นคนอื่นในห้องเดียวกัน
      if (wasDisconnected) {
        socket.to(socketRoom).emit("player-reconnected", {
          room_player_id: player.room_player_id,
          player_name: player.player_name,
        });
      } else {
        socket.to(socketRoom).emit("player-joined", {
          room_player_id: player.room_player_id,
          player_name: player.player_name,
        });
      }

      console.log(`${player.player_name} joined Socket Room: ${roomCode}`);
    } catch (error) {
      console.error("Socket join-room error:", error);

      socket.emit("join-room-error", {
        message: "Internal server error",
      });
    }
  });

  socket.on("disconnecting", async () => {
    try {
      const roomPlayerId = socket.data.roomPlayerId;
      const roomId = socket.data.roomId;
      const roomCode = socket.data.roomCode;

      // ถ้า Socket นี้ไม่ได้ Join ห้องไว้ ก็ไม่ต้องทำอะไร
      if (!roomPlayerId || !roomId || !roomCode) {
        return;
      }

      const socketRoom = `room:${roomCode}`;

      // ตรวจสอบว่ายังมี Socket อื่นของผู้เล่นคนเดียวกันอยู่หรือไม่
      const connectedSockets = await io.in(socketRoom).fetchSockets();

      const otherSockets = connectedSockets.filter(
        (client) =>
          client.id !== socket.id &&
          String(client.data.roomPlayerId) === String(roomPlayerId),
      );

      // ถ้ายังมีแท็บอื่นเชื่อมต่ออยู่ ไม่เปลี่ยนสถานะ
      if (otherSockets.length > 0) {
        console.log(
          `Player ${roomPlayerId} still has another active connection`,
        );
        return;
      }

      // ไม่มี Socket อื่นแล้ว จึงเปลี่ยนสถานะเป็น disconnected
      await pool.query(
        `UPDATE room_players
       SET connection_status = 'disconnected'
       WHERE room_player_id = $1
         AND room_id = $2`,
        [roomPlayerId, roomId],
      );

      // ดึงรายชื่อผู้เล่นล่าสุด
      const playersResult = await pool.query(
        `SELECT
         room_player_id,
         player_name,
         connection_status
       FROM room_players
       WHERE room_id = $1
       ORDER BY joined_at ASC`,
        [roomId],
      );

      // แจ้งผู้เล่นคนอื่นว่ามีคน Disconnect
      io.to(socketRoom).emit("player-disconnected", {
        room_player_id: roomPlayerId,
      });

      // ส่งรายชื่อผู้เล่นล่าสุดให้ทุกคน
      io.to(socketRoom).emit("player-list-updated", {
        players: playersResult.rows,
      });

      console.log(`Player ${roomPlayerId} disconnected from room ${roomCode}`);
    } catch (error) {
      console.error("Socket disconnect error:", error);
    }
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
