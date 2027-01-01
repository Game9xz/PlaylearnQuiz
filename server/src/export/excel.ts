import ExcelJS from "exceljs";
import type {
  GameReport,
  ReportAnswer,
  ReportQuestion,
} from "../services/export.service";

// สร้างไฟล์ Excel 3 ชีต: Overview, Participant Summary, Answer Details
// ข้อความทั้งหมดใส่เป็นค่าในช่อง ไม่ใช่สูตร ชื่อที่ขึ้นต้นด้วย = จึงไม่ถูกคำนวณ
// ใส่สีลงในช่องโดยตรง (ไม่ใช้ Conditional Formatting) ให้เหมือนกันทั้ง Excel และ Google Sheets
// ข้อมูลที่ระบบไม่มีแสดงเป็น —

// คะแนนของแต่ละโหมดเป็นคนละหน่วย
const MODES: Record<string, { name: string; score: string }> = {
  classic: { name: "Classic", score: "คะแนน" },
  racing: { name: "Racing", score: "เมตร" },
  gold_quest: { name: "Gold Quest", score: "ทอง" },
  coop_boss: { name: "Coop Boss", score: "ดาเมจ" },
  tower_defense: { name: "Tower Defense", score: "ดาเมจ + เลือดฐาน x5" },
};

const EMPTY = "—";
const PERCENT = "0.0%";
const DURATION = "hh:mm:ss.0";

// ARGB ตามโทนสีของหน้าเว็บ PlayLearn
const COLOR = {
  navy: "FF1E2459",
  purple: "FF8E63FF",
  lavender: "FFEDE7FF",
  white: "FFFFFFFF",
  stripe: "FFF7F8FC",
  line: "FFD5D9E8",
  muted: "FF66709A",
  green: "FFD6F5E3",
  greenText: "FF137A43",
  red: "FFFFDADA",
  redText: "FFB42318",
  yellow: "FFFFF1C2",
  gray: "FFE7E9F0",
  gold: "FFFFD84D",
};

const fill = (argb: string): ExcelJS.Fill => ({
  type: "pattern",
  pattern: "solid",
  fgColor: { argb },
});

const thin = { style: "thin" as const, color: { argb: COLOR.line } };
const BORDER = { top: thin, left: thin, bottom: thin, right: thin };

type Tone = "green" | "red" | "yellow" | "gray";

function paint(cell: ExcelJS.Cell, tone: Tone) {
  cell.fill = fill(COLOR[tone]);

  if (tone === "green" || tone === "red") {
    cell.font = { ...cell.font, color: { argb: COLOR[`${tone}Text`] } };
  }
}

// ---------- การคำนวณ ----------
const correctCount = (answers: ReportAnswer[]) =>
  answers.filter((a) => a.is_correct).length;

// สัดส่วน 0-1 (Excel แสดงเป็น %) จากคำตอบที่ส่งเท่านั้น
const ratio = (answers: ReportAnswer[]) =>
  answers.length ? correctCount(answers) / answers.length : null;

const accuracyTone = (value: number | null): Tone =>
  value === null
    ? "gray"
    : value >= 0.8
      ? "green"
      : value >= 0.5
        ? "yellow"
        : "red";

// Excel เก็บระยะเวลาเป็นสัดส่วนของวัน คิดเฉพาะคำตอบที่มีเวลา
function duration(answers: ReportAnswer[], kind: "average" | "total") {
  const times = answers.flatMap((a) =>
    a.elapsed_ms === null ? [] : [Math.max(a.elapsed_ms, 0)],
  );

  if (times.length === 0) return null;

  const total = times.reduce((sum, ms) => sum + ms, 0);

  return (kind === "total" ? total : total / times.length) / 86_400_000;
}

function groupBy(answers: ReportAnswer[], key: keyof ReportAnswer) {
  const groups = new Map<string, ReportAnswer[]>();

  for (const answer of answers) {
    const id = String(answer[key]);
    const group = groups.get(id);

    if (group) group.push(answer);
    else groups.set(id, [answer]);
  }

  return groups;
}

export const formatDate = (date: Date) =>
  date.toLocaleString("th-TH", {
    timeZone: "Asia/Bangkok",
    dateStyle: "medium",
    timeStyle: "short",
  });

// ---------- การจัดรูปแบบ ----------
interface Column {
  header: string;
  width: number;
  align?: "left" | "center";
  format?: string;
}

export function addSheet(workbook: ExcelJS.Workbook, name: string, columns: Column[]) {
  const sheet = workbook.addWorksheet(name, {
    pageSetup: { orientation: "landscape", fitToPage: true, fitToHeight: 0 },
  });

  columns.forEach((column, index) => {
    sheet.getColumn(index + 1).width = column.width;
  });

  return sheet;
}

export function addTitle(sheet: ExcelJS.Worksheet, text: string, lastColumn: number) {
  sheet.mergeCells(1, 1, 1, lastColumn);

  const cell = sheet.getCell(1, 1);
  cell.value = text;
  cell.font = { bold: true, size: 16, color: { argb: COLOR.white } };
  cell.fill = fill(COLOR.navy);
  cell.alignment = { vertical: "middle", indent: 1 };
  sheet.getRow(1).height = 30;
}

// การ์ดสรุป: ชื่อหัวข้ออยู่บน ค่าอยู่ล่าง กินหลายคอลัมน์ได้
function addCard(
  sheet: ExcelJS.Worksheet,
  row: number,
  from: number,
  to: number,
  label: string,
  value: ExcelJS.CellValue,
  format?: string,
) {
  [label, value ?? EMPTY].forEach((content, offset) => {
    const line = row + offset;
    if (to > from) sheet.mergeCells(line, from, line, to);

    const cell = sheet.getCell(line, from);
    cell.value = content;
    cell.fill = fill(COLOR.lavender);
    cell.alignment = {
      vertical: "middle",
      horizontal: "center",
      wrapText: true,
    };
    cell.font = offset
      ? { bold: true, size: 13, color: { argb: COLOR.navy } }
      : { size: 9, color: { argb: COLOR.muted } };
    cell.border = offset
      ? { left: thin, right: thin, bottom: thin }
      : { left: thin, right: thin, top: thin };
    if (offset && format) cell.numFmt = format;
  });

  sheet.getRow(row).height = 16;
  sheet.getRow(row + 1).height = 30;
}

export function addHeader(
  sheet: ExcelJS.Worksheet,
  rowNumber: number,
  columns: Column[],
) {
  const row = sheet.getRow(rowNumber);
  row.height = 34;

  columns.forEach((column, index) => {
    const cell = row.getCell(index + 1);
    cell.value = column.header;
    cell.font = { bold: true, color: { argb: COLOR.white } };
    cell.fill = fill(COLOR.purple);
    cell.border = BORDER;
    cell.alignment = {
      vertical: "middle",
      horizontal: "center",
      wrapText: true,
    };
  });
}

// ใส่หนึ่งแถว ค่าว่าง (null) แสดงเป็น — บนพื้นเทาตามคอลัมน์
export function addDataRow(
  sheet: ExcelJS.Worksheet,
  rowNumber: number,
  columns: Column[],
  values: (string | number | null | undefined)[],
) {
  const row = sheet.getRow(rowNumber);
  // Excel ไม่ปรับความสูงให้เอง จึงประมาณจำนวนบรรทัดของช่องที่ยาวที่สุด
  const lines = columns.map((column, index) =>
    Math.ceil(String(values[index] ?? "").length / column.width),
  );
  row.height = Math.max(20, Math.min(Math.max(...lines), 10) * 16);

  columns.forEach((column, index) => {
    const value = values[index] ?? null;
    const cell = row.getCell(index + 1);
    cell.value = value ?? EMPTY;
    cell.border = BORDER;
    cell.alignment = {
      vertical: "middle",
      horizontal: value === null ? "center" : (column.align ?? "center"),
      wrapText: true,
    };
    if (column.format) cell.numFmt = column.format;
    if (rowNumber % 2) cell.fill = fill(COLOR.stripe);
  });

  return row;
}

function freezeAndFilter(
  sheet: ExcelJS.Worksheet,
  headerRow: number,
  frozenColumns: number,
  lastRow: number,
  lastColumn: number,
) {
  sheet.views = [{ state: "frozen", xSplit: frozenColumns, ySplit: headerRow }];
  sheet.autoFilter = {
    from: { row: headerRow, column: 1 },
    to: { row: Math.max(lastRow, headerRow), column: lastColumn },
  };
}

// ---------- รายงาน ----------
export function buildWorkbook(report: GameReport) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "PlayLearn";

  const mode = MODES[report.game_mode] ?? {
    name: report.game_mode,
    score: "คะแนน",
  };
  const byPlayer = groupBy(report.answers, "session_player_id");
  const byQuestion = groupBy(report.answers, "session_question_id");
  const answersOf = (id: string) => byPlayer.get(String(id)) ?? [];

  const questions = new Map<string, ReportQuestion>(
    report.questions.map((q) => [String(q.session_question_id), q]),
  );
  const optionText = (questionId: string, key: string | null | undefined) => {
    if (!key) return null;
    const option = questions
      .get(questionId)
      ?.options.find((o) => o.option_key === key);

    return option ? `${key}. ${option.option_text}` : key;
  };

  // จำนวนคนที่ไม่ได้ตอบข้อนั้นเลย (บางโหมดคนหนึ่งตอบข้อเดิมได้หลายครั้ง)
  const unattempted = (answers: ReportAnswer[]) =>
    report.players.length -
    new Set(answers.map((a) => String(a.session_player_id))).size;

  const totalCorrect = correctCount(report.answers);
  const totalIncorrect = report.answers.length - totalCorrect;
  const totalUnattempted = report.questions.reduce(
    (sum, q) =>
      sum + unattempted(byQuestion.get(String(q.session_question_id)) ?? []),
    0,
  );
  const overallAccuracy = ratio(report.answers);

  buildOverview();
  buildParticipants();
  buildDetails();

  return workbook;

  // ---------- ชีต 1: ภาพรวมและผลรายข้อ ----------
  function buildOverview() {
    const fixed: Column[] = [
      { header: "Q #", width: 7 },
      { header: "Question", width: 48, align: "left" },
      { header: "Media", width: 9 },
      { header: "Q Type", width: 9 },
      { header: "Accuracy", width: 13, format: PERCENT },
      { header: "Avg. Answering Time", width: 18, format: DURATION },
      { header: "Correct", width: 11 },
      { header: "Incorrect", width: 12 },
      { header: "Unattempted", width: 15 },
    ];
    // ช่องผู้เล่น = ถูก/ตอบ
    const columns: Column[] = [
      ...fixed,
      ...report.players.map((p) => ({ header: p.player_name, width: 14 })),
    ];
    const HEADER = 6;
    const sheet = addSheet(workbook, "Overview", columns);

    addTitle(sheet, `PlayLearn · รายงานผลเกม ${mode.name}`, fixed.length);
    addCard(sheet, 2, 1, 2, "Question Set", report.set_title);
    addCard(sheet, 2, 3, 4, "Game Mode", mode.name);
    addCard(sheet, 2, 5, 6, "Date Played", formatDate(report.started_at));
    addCard(sheet, 2, 7, 9, "Room Code", report.room_code);
    addCard(sheet, 4, 1, 2, "Total Players", report.players.length);
    addCard(sheet, 4, 3, 4, "Average Accuracy", overallAccuracy, PERCENT);
    addCard(sheet, 4, 5, 6, "Total Correct", totalCorrect);
    addCard(sheet, 4, 7, 7, "Total Incorrect", totalIncorrect);
    addCard(sheet, 4, 8, 9, "Total Unattempted", totalUnattempted);
    addHeader(sheet, HEADER, columns);

    report.questions.forEach((question, index) => {
      const answers =
        byQuestion.get(String(question.session_question_id)) ?? [];
      const own = groupBy(answers, "session_player_id");
      const results = report.players.map(
        (p) => own.get(String(p.session_player_id)) ?? [],
      );
      const accuracy = ratio(answers);
      const correct = correctCount(answers);
      const row = addDataRow(sheet, HEADER + 1 + index, columns, [
        question.question_order,
        question.question_text,
        null,
        "mc",
        accuracy,
        duration(answers, "average"),
        correct,
        answers.length - correct,
        unattempted(answers),
        ...results.map((list) =>
          list.length ? `${correctCount(list)}/${list.length}` : null,
        ),
      ]);

      paint(row.getCell(5), accuracyTone(accuracy));
      results.forEach((list, i) => {
        const right = correctCount(list);
        paint(
          row.getCell(fixed.length + 1 + i),
          !list.length
            ? "gray"
            : right === list.length
              ? "green"
              : right === 0
                ? "red"
                : "yellow",
        );
      });
    });

    const lastRow = HEADER + report.questions.length;
    const totals = addDataRow(sheet, lastRow + 1, columns, [
      "",
      "รวมทั้งหมด",
      "",
      "",
      overallAccuracy,
      duration(report.answers, "average"),
      totalCorrect,
      totalIncorrect,
      totalUnattempted,
      ...report.players.map((p) => {
        const list = answersOf(p.session_player_id);
        return list.length ? `${correctCount(list)}/${list.length}` : null;
      }),
    ]);
    totals.height = 24;
    totals.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: COLOR.navy } };
      cell.fill = fill(COLOR.lavender);
      cell.border = {
        ...BORDER,
        top: { style: "medium", color: { argb: COLOR.navy } },
      };
    });

    freezeAndFilter(sheet, HEADER, 2, lastRow, columns.length);
  }

  // ---------- ชีต 2: สรุปรายคน ----------
  function buildParticipants() {
    const columns: Column[] = [
      { header: "Rank", width: 9 },
      { header: "Player Name", width: 30, align: "left" },
      {
        header: `Total Score (${mode.score})`,
        width: 22,
        format: "#,##0",
      },
      { header: "Accuracy (%)", width: 15, format: PERCENT },
      { header: "Correct", width: 11 },
      { header: "Incorrect", width: 12 },
      { header: "Unattempted", width: 15 },
      { header: "Average Answering Time", width: 20, format: DURATION },
      { header: "Total Answering Time", width: 20, format: DURATION },
    ];
    const isTower = report.game_mode === "tower_defense";
    if (isTower) {
      columns.push(
        { header: "เลือดฐาน", width: 13, format: "#,##0" },
        { header: "ดาเมจ", width: 13, format: "#,##0" },
      );
    }
    const HEADER = 4;
    const sheet = addSheet(workbook, "Participant Summary", columns);
    const scores = report.players.map((p) => p.total_score);
    const leaders = report.players.filter((p) => p.final_rank === 1);

    addTitle(sheet, "Participant Summary", columns.length);
    addCard(sheet, 2, 1, 2, "Total Players", report.players.length);
    addCard(
      sheet,
      2,
      3,
      3,
      `Average Score (${mode.score})`,
      scores.length
        ? scores.reduce((sum, s) => sum + s, 0) / scores.length
        : null,
      "#,##0.0",
    );
    addCard(sheet, 2, 4, 5, "Average Accuracy", overallAccuracy, PERCENT);
    addCard(
      sheet,
      2,
      6,
      9,
      "อันดับ 1",
      // คะแนนเท่ากันได้อันดับเดียวกันหลายคน
      leaders.length > 3
        ? `${leaders.length} คน`
        : leaders.map((p) => p.player_name).join(", ") || null,
    );
    addHeader(sheet, HEADER, columns);

    report.players.forEach((player, index) => {
      const answers = answersOf(player.session_player_id);
      const answered = new Set(
        answers.map((a) => String(a.session_question_id)),
      );
      const accuracy = ratio(answers);
      const correct = correctCount(answers);
      const row = addDataRow(sheet, HEADER + 1 + index, columns, [
        player.final_rank,
        player.player_name,
        player.total_score,
        accuracy,
        correct,
        answers.length - correct,
        report.questions.length - answered.size,
        duration(answers, "average"),
        duration(answers, "total"),
        ...(isTower ? [player.base_hp, player.damage_dealt] : []),
      ]);

      paint(row.getCell(4), accuracyTone(accuracy));

      if (player.final_rank === 1) {
        [1, 2, 3].forEach((column) => {
          row.getCell(column).fill = fill(COLOR.gold);
          row.getCell(column).font = { bold: true };
        });
      }
    });

    freezeAndFilter(
      sheet,
      HEADER,
      2,
      HEADER + report.players.length,
      columns.length,
    );
  }

  // ---------- ชีต 3: คำตอบทุกครั้ง เรียงตามอันดับผู้เล่น แล้วตามเลขข้อ ----------
  function buildDetails() {
    const columns: Column[] = [
      { header: "Player Name", width: 24, align: "left" },
      { header: "Question Number", width: 12 },
      { header: "Question", width: 52, align: "left" },
      { header: "Selected Answer", width: 28, align: "left" },
      { header: "Correct Answer", width: 28, align: "left" },
      { header: "Result", width: 12 },
      { header: "Answering Time", width: 17, format: DURATION },
      { header: `Points Earned (${mode.score})`, width: 20, format: "#,##0" },
    ];
    const HEADER = 2;
    const sheet = addSheet(workbook, "Answer Details", columns);
    const order = (answer: ReportAnswer) =>
      questions.get(String(answer.session_question_id))?.question_order ?? 0;
    let rowNumber = HEADER;

    addTitle(sheet, "Answer Details", columns.length);
    addHeader(sheet, HEADER, columns);

    for (const player of report.players) {
      // sort แบบคงลำดับเดิม ข้อที่ตอบซ้ำจึงยังเรียงตามเวลา
      const answers = [...answersOf(player.session_player_id)].sort(
        (a, b) => order(a) - order(b),
      );

      for (const answer of answers) {
        const id = String(answer.session_question_id);
        const question = questions.get(id);
        const row = addDataRow(sheet, ++rowNumber, columns, [
          player.player_name,
          question?.question_order,
          question?.question_text,
          optionText(id, answer.selected_option_key),
          optionText(id, question?.correct_option_key),
          answer.is_correct ? "Correct" : "Incorrect",
          duration([answer], "total"),
          // tower_defense ไม่ได้บันทึกคะแนนรายข้อ
          answer.points,
        ]);

        paint(row.getCell(6), answer.is_correct ? "green" : "red");
      }
    }

    freezeAndFilter(sheet, HEADER, 1, rowNumber, columns.length);
  }
}
