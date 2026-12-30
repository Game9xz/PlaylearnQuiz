import type { Question } from '../types'

/** ผลรวมรหัสอักขระของ id ผู้เล่น (ใช้เป็น seed ให้ผลจำลองคงที่ในทุกเครื่อง) */
export function stableSeed(value: string): number {
  let seed = 0
  for (let i = 0; i < value.length; i += 1) seed += value.charCodeAt(i)
  return seed
}

/** ผู้เล่นจำลองตอบถูก 4 ใน 5 ข้อ */
export function simulatedCorrect(seed: number, questionIndex: number): boolean {
  return (seed + questionIndex * 7) % 5 !== 0
}

/** เวลาที่ผู้เล่นจำลองใช้ตอบ (35%–95% ของเวลาจำกัด) */
export function simulatedTime(seed: number, questionIndex: number, timeLimit: number): number {
  const limit = Math.max(1, timeLimit)
  const bucket = Math.abs(seed * 31 + questionIndex * 17) % 61
  const ratio = 0.35 + bucket / 100
  return Math.round(ratio * limit * 10) / 10
}

/** คะแนนโหมด Classic: 100 + โบนัสตามเวลาที่เหลือ (สูงสุด 200) */
export function classicScore(timeLeft: number, timeLimit: number): number {
  const bonus = (timeLeft / Math.max(1, timeLimit)) * 100
  return 100 + Math.floor(bonus + 0.5)
}

/** ความคืบหน้าการแข่งรถต่อข้อ (%) */
export function racingProgress(questionCount: number, timeLeft: number, timeLimit: number): number {
  const perQuestion = 100 / Math.max(1, questionCount)
  const speedRatio = Math.max(0, Math.min(1, timeLeft / Math.max(1, timeLimit)))
  return Math.ceil(perQuestion * (0.85 + speedRatio * 0.15))
}

/** ดาเมจที่ผู้เล่นทำกับบอส: 25 + โบนัสเวลา (สูงสุด 50) */
export function bossDamage(timeLeft: number, timeLimit: number): number {
  const damage = (timeLeft / Math.max(1, timeLimit)) * 25
  return 25 + Math.floor(damage + 0.5)
}

/** ดาเมจจากผู้เล่นจำลองต่อคน (12–20) */
export function simulatedBossDamage(seed: number, questionIndex: number): number {
  return 12 + (Math.abs(seed + questionIndex * 11) % 9)
}

/** คืนเงินเมื่อขายป้อม (ครึ่งราคา) */
export function towerSellRefund(cost: number): number {
  return Math.floor(Math.max(0, cost) / 2)
}

/** เลือดป้อมของผู้เล่นจำลอง (ตอบถูกมาก → สร้างป้อมได้มาก → มอนรั่วน้อย) */
export function simulatedBaseHp(seed: number, questions: Question[]): number {
  if (questions.length === 0) return 100
  let correct = 0
  questions.forEach((_, index) => {
    if (simulatedCorrect(seed, index)) correct += 1
  })
  const ratio = correct / questions.length
  const base = 40 + ratio * 60
  const jitter = (Math.abs(seed * 7 + questions.length) % 21) - 10
  return Math.max(0, Math.min(100, Math.round(base + jitter)))
}

/** จำนวนกระสุน Barrage ในโหมด Co-op */
export function coopBarrageCount(totalDamage: number): number {
  return Math.max(2, Math.min(6, 2 + Math.floor(totalDamage / 12)))
}

export interface SimulatedOutcome {
  correctAnswers: number
  totalAnswered: number
  avgTime: number
  score: number
}

/** คำนวณผลรวมของผู้เล่นจำลอง ณ จบเกม */
export function simulatedOutcome(seed: number, questions: Question[]): SimulatedOutcome {
  let correct = 0
  let timeSum = 0
  questions.forEach((question, index) => {
    if (simulatedCorrect(seed, index)) correct += 1
    timeSum += simulatedTime(seed, index, question.timeLimit)
  })
  const total = questions.length
  return {
    correctAnswers: correct,
    totalAnswered: total,
    avgTime: total > 0 ? Math.round((timeSum / total) * 10) / 10 : 0,
    score: correct * 100 + (Math.abs(seed) % 60),
  }
}
