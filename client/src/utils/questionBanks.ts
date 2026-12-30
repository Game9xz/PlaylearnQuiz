import { MOCK_BANKS } from '../data/mockData'
import type { Answer, Question, QuestionBank } from '../types'

const STORAGE_KEY = 'playlearn_custom_question_banks'
const DELETED_KEY = 'playlearn_deleted_question_banks'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isAnswer(value: unknown): value is Answer {
  if (!isRecord(value)) return false
  return typeof value.id === 'string'
    && typeof value.text === 'string'
    && typeof value.correct === 'boolean'
}

function isQuestion(value: unknown): value is Question {
  if (!isRecord(value)) return false
  return typeof value.id === 'string'
    && typeof value.text === 'string'
    && (value.image === undefined || typeof value.image === 'string')
    && typeof value.timeLimit === 'number'
    && Array.isArray(value.answers)
    && value.answers.every(isAnswer)
}

function isQuestionBank(value: unknown): value is QuestionBank {
  if (!isRecord(value)) return false
  return typeof value.id === 'string'
    && typeof value.title === 'string'
    && typeof value.description === 'string'
    && typeof value.author === 'string'
    && typeof value.isPublic === 'boolean'
    && typeof value.plays === 'number'
    && Array.isArray(value.questions)
    && value.questions.every(isQuestion)
}

function readSavedBanks(): QuestionBank[] {
  const stored = localStorage.getItem(STORAGE_KEY)
  if (!stored) return []
  const parsed: unknown = JSON.parse(stored)
  if (!Array.isArray(parsed)) return []
  return parsed.filter(isQuestionBank)
}

function readDeletedIds(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(DELETED_KEY) || '[]')
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

function writeDeletedIds(ids: string[]): void {
  localStorage.setItem(DELETED_KEY, JSON.stringify(ids))
}

export function getQuestionBanks(): QuestionBank[] {
  const deleted = new Set(readDeletedIds())
  const savedBanks = readSavedBanks()
  const savedById = new Map(savedBanks.map((bank) => [bank.id, bank]))
  const builtInIds = new Set(MOCK_BANKS.map((bank) => bank.id))
  return [
    ...MOCK_BANKS.filter((bank) => !deleted.has(bank.id)).map((bank) => savedById.get(bank.id) ?? bank),
    ...savedBanks.filter((bank) => !builtInIds.has(bank.id) && !deleted.has(bank.id)),
  ]
}

export function saveQuestionBank(bank: QuestionBank): void {
  const savedBanks = readSavedBanks()
  const existingIndex = savedBanks.findIndex((savedBank) => savedBank.id === bank.id)
  if (existingIndex >= 0) savedBanks[existingIndex] = bank
  else savedBanks.push(bank)
  localStorage.setItem(STORAGE_KEY, JSON.stringify(savedBanks))
  // ชุดคำถามที่ถูกบันทึกใหม่ไม่ควรค้างอยู่ในรายการที่ถูกลบ
  const deleted = readDeletedIds()
  if (deleted.includes(bank.id)) writeDeletedIds(deleted.filter((id) => id !== bank.id))
}

export function deleteQuestionBank(id: string): void {
  const savedBanks = readSavedBanks().filter((bank) => bank.id !== id)
  localStorage.setItem(STORAGE_KEY, JSON.stringify(savedBanks))
  const deleted = readDeletedIds()
  if (!deleted.includes(id)) writeDeletedIds([...deleted, id])
}
