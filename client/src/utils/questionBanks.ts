import { useSyncExternalStore } from 'react'
import { fetchBanks, pushBank, removeBank } from '../api/questionSets'
import { getToken, isStudentToken } from '../api/http'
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

/* ===== ครูที่ login กับ server: ชุดคำถามอยู่บน server เก็บ cache ไว้ให้อ่านแบบ sync ===== */
const SERVER_KEY = 'playlearn_server_banks'
const listeners = new Set<() => void>()
let serverBanks: QuestionBank[] | null = null

export const usesServerBanks = () => Boolean(getToken()) && !isStudentToken()

function readServerCache(): QuestionBank[] {
  if (serverBanks) return serverBanks
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SERVER_KEY) || '[]')
    serverBanks = Array.isArray(parsed) ? parsed.filter(isQuestionBank) : []
  } catch {
    serverBanks = []
  }
  return serverBanks
}

function writeServerCache(banks: QuestionBank[]) {
  serverBanks = banks
  try {
    localStorage.setItem(SERVER_KEY, JSON.stringify(banks))
  } catch {
    /* พื้นที่เต็ม: ใช้ cache ในหน่วยความจำต่อ */
  }
  listeners.forEach((listener) => listener())
}

export function clearServerBanks(): void {
  writeServerCache([])
  localStorage.removeItem(SERVER_KEY)
}

export async function refreshServerBanks(author: string): Promise<void> {
  const token = getToken()
  if (!token || !usesServerBanks()) return
  const banks = await fetchBanks(author)
  // ออกจากระบบหรือเปลี่ยนบัญชีระหว่างโหลด ให้ทิ้งผลลัพธ์
  if (getToken() === token) writeServerCache(banks)
}

export async function saveServerBank(bank: QuestionBank, onProgress?: (bank: QuestionBank) => void): Promise<void> {
  const previous = readServerCache().find((item) => item.id === bank.id)
  try {
    await pushBank(bank, previous, onProgress)
  } finally {
    await refreshServerBanks(bank.author).catch(() => {})
  }
}

export async function deleteServerBank(id: string): Promise<void> {
  await removeBank(id)
  writeServerCache(readServerCache().filter((bank) => bank.id !== id))
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

let localSnapshot: { key: string; banks: QuestionBank[] } = { key: '', banks: [] }
function snapshot(): QuestionBank[] {
  if (usesServerBanks()) return readServerCache()
  // useSyncExternalStore ต้องได้ array ตัวเดิมถ้าข้อมูลไม่เปลี่ยน
  const key = `${localStorage.getItem(STORAGE_KEY)}|${localStorage.getItem(DELETED_KEY)}`
  if (key !== localSnapshot.key) localSnapshot = { key, banks: getQuestionBanks() }
  return localSnapshot.banks
}

/** ใช้ในหน้าที่ต้อง render ใหม่เมื่อโหลดจาก server เสร็จ */
export function useQuestionBanks(): QuestionBank[] {
  return useSyncExternalStore(subscribe, snapshot)
}

export function getQuestionBanks(): QuestionBank[] {
  if (usesServerBanks()) return readServerCache()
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

/** เปลี่ยนชื่อผู้ใช้: ชุดคำถามที่เก็บในเครื่องผูกกับชื่อ ต้องเปลี่ยนตามไม่งั้นหาย */
export function renameLocalAuthor(from: string, to: string): void {
  const banks = readSavedBanks()
  if (!banks.some((bank) => bank.author === from)) return
  localStorage.setItem(STORAGE_KEY, JSON.stringify(banks.map((bank) => (bank.author === from ? { ...bank, author: to } : bank))))
}
