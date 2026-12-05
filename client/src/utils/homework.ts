import type { Homework, HomeworkSubmission } from '../types'

const STORAGE_KEY = 'playlearn_homeworks'

function makeId() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
}

function makeJoinCode() {
  // 6-char alphanumeric join code
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let code = ''
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)]
  return code
}

function readAll(): Homework[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as Homework[]) : []
  } catch {
    return []
  }
}

function writeAll(items: Homework[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
}

export function getHomeworks(): Homework[] {
  return readAll().sort((a, b) => b.createdAt - a.createdAt)
}

export function getHomeworkById(id: string): Homework | undefined {
  return readAll().find((h) => h.id === id)
}

export function getHomeworkByJoinCode(code: string): Homework | undefined {
  const upper = code.toUpperCase()
  return readAll().find((h) => h.joinCode.toUpperCase() === upper)
}

export function createHomework(input: Omit<Homework, 'id' | 'joinCode' | 'createdAt' | 'submissions'>): Homework {
  const hw: Homework = {
    ...input,
    id: makeId(),
    joinCode: makeJoinCode(),
    createdAt: Date.now(),
    submissions: [],
  }
  const all = readAll()
  all.push(hw)
  writeAll(all)
  return hw
}

export function updateHomework(id: string, patch: Partial<Homework>): Homework | undefined {
  const all = readAll()
  const idx = all.findIndex((h) => h.id === id)
  if (idx === -1) return undefined
  all[idx] = { ...all[idx], ...patch }
  writeAll(all)
  return all[idx]
}

export function deleteHomework(id: string) {
  const all = readAll().filter((h) => h.id !== id)
  writeAll(all)
}

export function addSubmission(homeworkId: string, sub: Omit<HomeworkSubmission, 'id'>): Homework | undefined {
  const all = readAll()
  const idx = all.findIndex((h) => h.id === homeworkId)
  if (idx === -1) return undefined
  const submission: HomeworkSubmission = { ...sub, id: makeId() }
  all[idx] = { ...all[idx], submissions: [...all[idx].submissions, submission] }
  writeAll(all)
  return all[idx]
}
