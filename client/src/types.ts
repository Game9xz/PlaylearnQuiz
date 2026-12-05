export type Role = 'teacher' | 'student'

export interface User {
  id: string
  name: string
  role: Role
  email?: string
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

export interface Question {
  id: string
  text: string
  answers: Answer[]
  timeLimit: number
}

export interface QuestionBank {
  id: string
  title: string
  description: string
  author: string
  questions: Question[]
  isPublic: boolean
  plays: number
  cover?: string
  verified?: boolean
  editedAt?: number
}

export type GameMode = 'classic' | 'racing' | 'goldquest'

export interface Player {
  id: string
  name: string
  avatar: string
  score: number
}

/* ===== Homework / Assignments ===== */
export type GoalType = 'correct' | 'questions'

export interface QuestionResult {
  questionId: string
  questionText: string
  correct: boolean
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
