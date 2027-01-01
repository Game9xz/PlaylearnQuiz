import type { Server, Socket } from "socket.io";

// อันดับระหว่างรอ สำหรับโหมดที่ผู้เล่นจบก่อนเพื่อนได้ (racing, tower_defense)
//   server -> "finish-board"  { rows } ส่งเฉพาะคนที่เล่นจบแล้ว

export interface BoardRow {
  room_player_id: string;
  player_name: string;
  total_score: number;
  rank: number;
  done: boolean;
  /** racing = ข้อที่อยู่, tower_defense = ระลอกที่ผ่านแล้ว */
  progress: number;
}

// รวมการส่งของแต่ละห้อง ไม่ให้ถี่กว่าวินาทีละครั้ง (150 คนเล่นไล่กัน)
const BOARD_DELAY_MS = 1000;
const pending = new Set<string>();
const boardRoom = (roomCode: string) => `finish-board:${roomCode}`;

export function finishBoard(load: (sessionId: string) => Promise<BoardRow[]>) {
  return {
    // คนที่เพิ่งจบ (หรือต่อกลับหลังจบ) ได้อันดับทันที แล้วรับอัปเดตต่อ
    async join(socket: Socket, sessionId: string) {
      await socket.join(boardRoom(socket.data.roomCode));
      socket.emit("finish-board", { rows: await load(sessionId) });
    },

    // เรียกเมื่อความคืบหน้าของใครเปลี่ยน
    schedule(io: Server, roomCode: string, sessionId: string) {
      const room = boardRoom(roomCode);
      if (pending.has(room) || !io.sockets.adapter.rooms.has(room)) return;

      pending.add(room);
      setTimeout(async () => {
        pending.delete(room);
        try {
          io.to(room).emit("finish-board", { rows: await load(sessionId) });
        } catch (error) {
          console.error("finish-board error:", error);
        }
      }, BOARD_DELAY_MS);
    },
  };
}
