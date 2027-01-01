import ExcelJS from "exceljs";
import type { HomeworkReport } from "../services/homework.service";
import {
  addDataRow,
  addHeader,
  addSheet,
  addTitle,
  formatDate,
} from "./excel";

// ผลการบ้าน 2 ชีต: รายคน และรายข้อ
export function buildHomeworkWorkbook(report: HomeworkReport) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "PlayLearn";
  const total = report.questions.length;

  const players = [
    { header: "อันดับ", width: 9 },
    { header: "ชื่อ", width: 30, align: "left" as const },
    { header: `ตอบถูก (จาก ${total})`, width: 18 },
    { header: "ความแม่นยำ", width: 15, format: "0.0%" },
    { header: "สถานะ", width: 16 },
    { header: "จำนวนรอบ", width: 12 },
    { header: "ส่งเมื่อ", width: 24 },
  ];
  const first = addSheet(workbook, "ผลรายคน", players);
  addTitle(first, `${report.homework.title} · หมดเขต ${formatDate(report.homework.due_at)}`, players.length);
  addHeader(first, 2, players);
  report.players.forEach((player, index) => {
    addDataRow(first, 3 + index, players, [
      index + 1,
      player.name,
      player.correct,
      total ? player.correct / total : null,
      player.finished ? "ส่งแล้ว" : "ทำไม่จบ",
      player.attempts,
      player.submitted_at ? formatDate(player.submitted_at) : null,
    ]);
  });

  const questions = [
    { header: "ข้อ", width: 7 },
    { header: "คำถาม", width: 52, align: "left" as const },
    { header: "คำตอบที่ถูก", width: 28, align: "left" as const },
    { header: "ตอบ", width: 10 },
    { header: "ถูก", width: 10 },
    { header: "ผิด", width: 10 },
  ];
  const second = addSheet(workbook, "ผลรายข้อ", questions);
  addTitle(second, "ผลรายข้อ (ใช้รอบที่ดีที่สุดของแต่ละคน)", questions.length);
  addHeader(second, 2, questions);
  report.questions.forEach((question, index) => {
    addDataRow(second, 3 + index, questions, [
      index + 1,
      question.question_text,
      question.correct_text,
      question.answered,
      question.correct,
      question.answered - question.correct,
    ]);
  });

  return workbook;
}
