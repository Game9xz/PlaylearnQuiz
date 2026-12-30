import ExcelJS from "exceljs";
import { Readable } from "stream";
import { createQuestionSchema } from "../controllers/question.controller";
import type { CreateQuestionInput } from "./import.service";

export const MAX_QUESTIONS = 200;
const DEFAULT_TIME_LIMIT = 20;
const MAX_ERRORS = 50;
const KEYS = ["A", "B", "C", "D"] as const;

// ลำดับคอลัมน์ในไฟล์
export const HEADERS = [
  "คำถาม",
  "ตัวเลือก A",
  "ตัวเลือก B",
  "ตัวเลือก C",
  "ตัวเลือก D",
  "เฉลย (A-D)",
  "เวลา (วินาที)",
];

export type ParseResult =
  | { questions: CreateQuestionInput[] }
  | { message: string; errors?: { row: number; message: string }[] };

// xlsx เป็น zip: ดูขนาดหลังแตกจากสารบัญก่อน กันไฟล์เล็กที่แตกออกมาใหญ่มาก
function unzippedSize(data: Buffer) {
  let total = 0;
  const signature = Buffer.from([0x50, 0x4b, 0x01, 0x02]);

  for (
    let at = data.indexOf(signature);
    at >= 0 && at + 28 <= data.length;
    at = data.indexOf(signature, at + 4)
  ) {
    total += data.readUInt32LE(at + 24);
  }

  return total;
}

// Excel บันทึก CSV ภาษาไทยได้ทั้ง UTF-8 และ Windows-874 (ANSI)
function decodeText(data: Buffer) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    return new TextDecoder("windows-874").decode(data);
  }
}

async function loadSheet(data: Buffer) {
  const workbook = new ExcelJS.Workbook();

  if (data.subarray(0, 2).toString("latin1") === "PK") {
    if (unzippedSize(data) > 20 * 1024 * 1024) return null;
    await workbook.xlsx.load(data as any);
    return workbook.worksheets[0] ?? null;
  }

  // ไฟล์ .xls แบบเก่าหรือไฟล์อื่นที่ไม่ใช่ข้อความ
  if (data.includes(0)) return null;

  // map: เก็บเป็นข้อความตามที่พิมพ์ ไม่ให้แปลงเป็นตัวเลขหรือวันที่เอง
  return workbook.csv.read(Readable.from([decodeText(data)]), {
    map: (value: string) => value,
  });
}

export async function parseQuestions(data: Buffer): Promise<ParseResult> {
  const unreadable = { message: "อ่านไฟล์ไม่ได้ รองรับเฉพาะ .xlsx และ .csv" };
  let sheet: ExcelJS.Worksheet | null;

  try {
    sheet = await loadSheet(data);
  } catch {
    return unreadable;
  }

  if (!sheet) return unreadable;
  if (sheet.rowCount > 1000) {
    return { message: `นำเข้าได้ครั้งละไม่เกิน ${MAX_QUESTIONS} ข้อ` };
  }

  const questions: CreateQuestionInput[] = [];
  const errors: { row: number; message: string }[] = [];

  for (let number = 1; number <= sheet.rowCount; number++) {
    const cells = HEADERS.map((_, i) => sheet!.getRow(number).getCell(i + 1));
    const values = cells.map((cell) => String(cell.text ?? "").trim());

    if (values.every((value) => !value)) continue;

    const [text, a, b, c, d, answer, time] = values;
    const correct = answer.toUpperCase();

    // แถวแรกที่ช่องเฉลยไม่ใช่ A-D คือหัวตาราง
    if (number === 1 && !KEYS.includes(correct as never)) continue;

    const problems: string[] = [];
    const dated = cells.findIndex((cell) => cell.value instanceof Date);

    if (dated >= 0) {
      problems.push(
        `${HEADERS[dated]} ถูก Excel แปลงเป็นวันที่ ให้ตั้งเซลล์เป็นข้อความ`,
      );
    }
    if (!text) problems.push("ไม่มีคำถาม");
    else if (text.length > 2000) problems.push("คำถามยาวเกิน 2000 ตัวอักษร");

    [a, b, c, d].forEach((option, i) => {
      if (!option) problems.push(`ไม่มีตัวเลือก ${KEYS[i]}`);
      else if (option.length > 1000) {
        problems.push(`ตัวเลือก ${KEYS[i]} ยาวเกิน 1000 ตัวอักษร`);
      }
    });

    if (!KEYS.includes(correct as never)) {
      problems.push("เฉลยต้องเป็น A, B, C หรือ D");
    }

    const timeLimit = time ? Number(time) : DEFAULT_TIME_LIMIT;

    if (!Number.isInteger(timeLimit) || timeLimit < 5 || timeLimit > 300) {
      problems.push("เวลาต้องเป็นจำนวนเต็ม 5-300 วินาที");
    }

    // ใช้กติกาเดียวกับตอนสร้างทีละข้อเป็นด่านสุดท้าย
    const checked = createQuestionSchema.safeParse({
      question_text: text,
      time_limit: timeLimit,
      options: [a, b, c, d].map((option, i) => ({
        option_key: KEYS[i],
        option_text: option,
        is_correct: KEYS[i] === correct,
      })),
    });

    if (problems.length || !checked.success) {
      errors.push({
        row: number,
        message: problems.join(", ") || "ข้อมูลไม่ถูกต้อง",
      });
      if (errors.length >= MAX_ERRORS) break;
      continue;
    }

    questions.push({
      questionText: checked.data.question_text,
      timeLimit: checked.data.time_limit,
      options: checked.data.options.map((option) => ({
        optionKey: option.option_key,
        optionText: option.option_text,
        isCorrect: option.is_correct,
      })),
    });

    if (questions.length > MAX_QUESTIONS) {
      return { message: `นำเข้าได้ครั้งละไม่เกิน ${MAX_QUESTIONS} ข้อ` };
    }
  }

  if (errors.length) {
    return { message: "มีแถวที่ไม่ถูกต้อง ยังไม่ได้นำเข้าข้อใดเลย", errors };
  }
  if (!questions.length) return { message: "ไม่พบคำถามในไฟล์" };

  return { questions };
}

export async function buildTemplate() {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("คำถาม");

  sheet.columns = HEADERS.map((header, i) => ({
    header,
    width: i === 0 ? 50 : i < 5 ? 20 : 16,
    // คอลัมน์คำถามและตัวเลือกเป็นข้อความ กัน Excel แปลง 1/2 เป็นวันที่
    style: i < 5 ? { numFmt: "@" } : {},
  }));
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: 1 }];

  const help = workbook.addWorksheet("วิธีใช้");
  help.columns = [{ width: 90 }];
  [
    'กรอกคำถามในชีต "คำถาม" ตั้งแต่แถวที่ 2 (ระบบอ่านเฉพาะชีตแรก)',
    "ต้องมีตัวเลือกครบ 4 ข้อ และเฉลยเป็น A, B, C หรือ D",
    `เวลา 5-300 วินาที เว้นว่าง = ${DEFAULT_TIME_LIMIT} วินาที`,
    `นำเข้าได้ครั้งละไม่เกิน ${MAX_QUESTIONS} ข้อ ไฟล์ไม่เกิน 1 MB`,
    "ตัวอย่าง: 2 + 3 = ? | 4 | 5 | 6 | 7 | B | 20",
  ].forEach((line) => help.addRow([line]));

  return workbook.xlsx.writeBuffer();
}
