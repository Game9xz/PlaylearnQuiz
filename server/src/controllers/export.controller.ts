import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.middleware";
import { getGameHistory, getGameReport } from "../services/export.service";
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

export async function exportGameController(req: AuthRequest, res: Response) {
  const { roomCode } = req.params;

  if (typeof roomCode !== "string" || !/^[A-Z0-9]{8}$/.test(roomCode)) {
    return res.status(400).json({ message: "Invalid Room Code" });
  }

  try {
    const result = await getGameReport(roomCode, req.user!.userId);

    if (result.status === "ROOM_NOT_FOUND") {
      return res.status(404).json({ message: "Room not found" });
    }

    if (result.status === "NOT_FINISHED") {
      return res.status(409).json({ message: "Game is not finished yet" });
    }

    if (result.status === "NO_GAME") {
      return res
        .status(404)
        .json({ message: "No game was played in this room" });
    }

    const buffer = await buildWorkbook(result.report).xlsx.writeBuffer();

    res.attachment(`playlearn-${roomCode}.xlsx`);
    return res.send(Buffer.from(buffer));
  } catch (error) {
    console.error("Export Game Error:", error);

    return res.status(500).json({ message: "Internal server error" });
  }
}
