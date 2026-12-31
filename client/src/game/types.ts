import type { GameHostSettings, GameMode, Question, QuestionBank } from '../types'

export type Team = 'ember' | 'wave'

export interface LaunchPlayer {
  id: string
  name: string
  avatar: string
  team?: Team
}

/** ข้อมูลที่ส่งเข้ามาเมื่อเปิดหน้า /game */
export interface LaunchState {
  code: string
  bank: Partial<QuestionBank>
  mode?: GameMode
  hostName: string
  isHost: boolean
  playerName?: string
  players: LaunchPlayer[]
  startedAt: string
  settings?: GameHostSettings
}

export interface AnswerRecord {
  questionId: string
  playerId: string
  playerName: string
  selectedAnswerId: string
  selectedAnswerText: string
  correct: boolean
  timeTaken: number
  answeredAt: string
}

export interface PlayerResult {
  id: string
  name: string
  avatar: string
  score: number
  correctAnswers: number
  totalAnswered: number
  avgTime: number
  /** เลือดป้อมคงเหลือ (โหมด Tower Defense) — ใช้จัดอันดับ */
  baseHp?: number
  /** เวลาที่ทำเสร็จ (วินาที) — ใช้ตัดสินเมื่อเลือดป้อมเท่ากัน */
  finishSeconds?: number
}

export interface QuestionSummary {
  id: string
  text: string
  correctCount: number
  playerCount: number
}

export interface GameResult {
  mode: string
  score: number
  correctCount: number
  totalQuestions: number
  totalAnswered: number
  gold: number
  raceProgress: number
  bossHp: number
  bossMaxHp: number
  teamHp: number
  baseHp: number
  towerCount: number
  towerCoins: number
  endedAt: string
  answers: AnswerRecord[]
  players: PlayerResult[]
  questionSummaries: QuestionSummary[]
}

export interface Racer {
  id: string
  name: string
  avatar: string
  progress: number
  lane: number
  isCurrent: boolean
}

export interface Ally {
  id: string
  name: string
  avatar: string
  team: Team
  isCurrent: boolean
}

export type TowerTypeId = 'cannon' | 'crystal' | 'magic' | 'dragon-fire'

export interface TowerTypeInfo {
  id: TowerTypeId
  name: string
  cost: number
  damage: number
  sprite: string
  bullet: string
}

export interface PadState {
  index: number
  tower: TowerTypeId | null
  /** จำนวนป้อมที่ซ้อนอยู่จุดเดียวกัน (เกมออนไลน์) */
  count?: number
}

export interface PlacementState {
  step: 'tower' | 'slot'
  pendingTower: TowerTypeId | null
}

export interface FeedbackState {
  correct: boolean
  text: string
}

export interface AnswerReveal {
  selectedIndex: number
  correctIndex: number
}

export interface EngineState {
  mode: GameMode
  title: string
  questions: Question[]
  totalQuestions: number
  currentIndex: number
  question: Question | null
  timeLeft: number
  answered: boolean
  score: number
  correctCount: number
  gold: number
  raceProgress: number
  bossHp: number
  bossMaxHp: number
  teamHp: number
  baseHp: number
  towerCoins: number
  towerCount: number
  racers: Racer[]
  allies: Ally[]
  pads: PadState[]
  wave: number
  waveToken: number
  feedback: FeedbackState | null
  reveal: AnswerReveal | null
  chestPhase: boolean
  placement: PlacementState | null
  /** เวลาที่เหลือในช่วงวางป้อม (วินาที) */
  placementTimeLeft: number
  /** จำนวนมอนสเตอร์ที่ยังอยู่บนสนาม (โหมด Tower Defense) */
  monstersAlive: number
  /** กำลังรอเคลียร์มอนที่เหลือก่อนจบเกม */
  awaitingClear: boolean
  barrageTick: number
  classicMood: 'neutral' | 'happy' | 'sad'
  players: LaunchPlayer[]
  currentPlayerId: string
  isTeam: boolean
  finished: boolean
  result: GameResult | null
}
