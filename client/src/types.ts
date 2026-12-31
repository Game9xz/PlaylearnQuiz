export type Role = 'teacher' | 'student'

export interface User {
  id: string
  name: string
  role: Role
  /** super admin ของ server */
  isAdmin?: boolean
  email?: string
  joinedAt?: string
  dateOfBirth?: string
  school?: string
  subject?: string
  studentId?: string
  pin: string
  coins: number
}

export interface Answer {
  id: string
  text: string
  correct: boolean
}

export type QuestionType = 'multiple-choice' | 'fill-blank'

export interface Question {
  id: string
  text: string
  image?: string
  answers: Answer[]
  timeLimit: number
  type?: QuestionType
}

export interface QuestionBank {
  id: string
  title: string
  description: string
  author: string
  questions: Question[]
  isPublic: boolean
  /** admin ถอดไว้: แก้และลบได้ แต่นำไปเล่น สั่งการบ้าน คัดลอก หรือรวมไม่ได้ */
  blocked?: boolean
  plays: number
  cover?: string
  verified?: boolean
  editedAt?: number
}

export type GameMode = 'classic' | 'racing' | 'goldquest' | 'coop-boss-battle' | 'tower-defense'

export interface GameHostSettings {
  questionCount: number
  matchType: 'solo' | 'teams'
  questionOrder: 'random' | 'ordered'
  allowLateJoining: boolean
  useRandomNames: boolean
  mutePlayerSounds: boolean
  allowStudentAccounts: boolean
  chosenBlook: string
}

export interface Player {
  id: string
  name: string
  avatar: string
  score: number
}

export interface PlayerAnswerHistory {
  playerId: string
  playerName: string
  selectedAnswerId?: string
  selectedAnswerText?: string
  correct: boolean
  timeTaken?: number
  answeredAt: string
}

export interface QuestionHistorySnapshot {
  id: string
  text: string
  timeLimit: number
  answers: Answer[]
}

export interface PlayerHistory {
  id: string
  name: string
  avatar: string
  score: number
  correctAnswers: number
  totalAnswered: number
  avgTime?: number
}

export interface QuestionAnswerHistory {
  questionId: string
  questionText: string
  answers: PlayerAnswerHistory[]
}

/* ===== Homework / Assignments ===== */
export type GoalType = 'correct' | 'questions'

export interface QuestionResult {
  questionId: string
  questionText: string
  correct: boolean
  selectedAnswerId?: string
  selectedAnswerText?: string
}

export interface HomeworkSubmission {
  id: string
  studentId: string
  studentName: string
  startedAt: number
  completedAt?: number
  correctCount: number
  totalAnswered: number
  timePlayed: number // seconds
  questionResults: QuestionResult[]
}

export interface Homework {
  id: string
  joinCode: string
  bankId: string
  bankTitle: string
  bankCover?: string
  bankQuestionCount: number
  title: string
  dueDate: number
  goalType: GoalType
  goalValue: number
  allowStudentAccounts: boolean
  allowAllGameModes: boolean
  createdAt: number
  createdBy: string
  submissions: HomeworkSubmission[]
}

export interface BlookSkin {
  id: string
  name: string
  emoji: string
  badge: string
  price: number
  owned: boolean
}

export interface BlookPack {
  name: string
  skins: string[]
}
