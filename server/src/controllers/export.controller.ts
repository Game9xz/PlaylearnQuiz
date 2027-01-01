import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.middleware";
import {
  getGameHistory,
  getGameReport,
  deleteFinishedRoom,
} from "../services/export.service";
import { buildWorkbook } from "../export/excel";

export async function getGameHistoryController(
  req: AuthRequest,
  res: Response,
) {
  try {
    const games = await getGameHistory(req.user!.userId);

    return res.status(200).json({
      message: "Game history retrieved successfully",
      total: games.length,
      games,
    });
  } catch (error) {
    console.error("Get Game History Error:", error);

    return res.status(500).json({ message: "Internal server error" });
  }
}

// ผลเกมที่จบแล้ว ส่งตอบ error ให้เองแล้วคืน null เมื่อดูไม่ได้
async function findReport(req: AuthRequest, res: Response) {
  const { roomCode } = req.params;

  if (typeof roomCode !== "string" || !/^[A-Z0-9]{8}$/.test(roomCode)) {
    res.status(400).json({ message: "Invalid Room Code" });
    return;
  }

  try {
    const result = await getGameReport(roomCode, req.user!.userId);

    if (result.status === "ROOM_NOT_FOUND") {
      res.status(404).json({ message: "Room not found" });
      return;
    }

    if (result.status === "NOT_FINISHED") {
      res.status(409).json({ message: "Game is not finished yet" });
      return;
    }

    if (result.status === "NO_GAME") {
      res.status(404).json({ message: "No game was played in this room" });
      return;
    }

    return result.report;
  } catch (error) {
    console.error("Game Report Error:", error);

    res.status(500).json({ message: "Internal server error" });
  }
}

export async function exportGameController(req: AuthRequest, res: Response) {
  const report = await findReport(req, res);

  if (!report) return;

  try {
    const buffer = await buildWorkbook(report).xlsx.writeBuffer();

    res.attachment(`playlearn-${report.room_code}.xlsx`);
    return res.send(Buffer.from(buffer));
  } catch (error) {
    console.error("Export Game Error:", error);

    return res.status(500).json({ message: "Internal server error" });
  }
}

// สรุปสำหรับหน้า History: จำนวนข้อที่ตอบถูกและผิดของแต่ละคน
export async function getGameReportController(
  req: AuthRequest,
  res: Response,
) {
  const report = await findReport(req, res);

  if (!report) return;

  const players = report.players.map((player) => {
    const answers = report.answers.filter(
      (answer) => answer.session_player_id === player.session_player_id,
    );
    const correct = answers.filter((answer) => answer.is_correct).length;

    return {
      room_player_id: player.room_player_id,
      player_name: player.player_name,
      avatar: player.avatar,
      total_score: player.total_score,
      final_rank: player.final_rank,
      correct,
      incorrect: answers.length - correct,
    };
  });

  return res.status(200).json({
    message: "Game report retrieved successfully",
    room_code: report.room_code,
    game_mode: report.game_mode,
    set_title: report.set_title,
    started_at: report.started_at,
    players,
  });
}

export async function deleteGameHistoryController(
  req: AuthRequest,
  res: Response,
) {
  const { roomCode } = req.params;

  if (typeof roomCode !== "string" || !/^[A-Z0-9]{8}$/.test(roomCode)) {
    return res.status(400).json({ message: "Invalid Room Code" });
  }

  try {
    if (!(await deleteFinishedRoom(roomCode, req.user!.userId))) {
      return res.status(404).json({ message: "Room not found" });
    }

    return res.status(200).json({ message: "Game deleted" });
  } catch (error) {
    console.error("Delete Game History Error:", error);

    return res.status(500).json({ message: "Internal server error" });
  }
}
