/** การบ้าน (server: routes/homework.routes.ts) */
import { api, apiFile } from './http'
import type { LiveQuestion } from './rooms'

export interface HomeworkItem {
  homework_id: string
  code: string
  title: string
  due_at: string
  total_questions: number
  total_players: number
}

export interface HomeworkReport {
  homework: {
    homework_id: string
    code: string
    title: string
    set_title: string | null
    due_at: string
    allow_retake: boolean
    show_answer: boolean
  }
  players: {
    name: string
    correct: number
    answers: unknown[]
    finished: boolean
    attempts: number
    duration_seconds: number | null
    submitted_at: string | null
  }[]
  questions: { question_text: string; correct_text?: string; answered: number; correct: number }[]
}

export const createHomework = (body: {
  set_id: string
  title: string
  due_at: string
  allow_retake: boolean
  show_answer: boolean
}) => api<{ homework_id: string }>('/api/homework', { method: 'POST', body })

export const listHomeworks = () => api<{ homeworks: HomeworkItem[] }>('/api/homework').then((data) => data.homeworks)
export const getHomeworkReport = (id: string) => api<HomeworkReport>(`/api/homework/${id}`)
export const deleteHomework = (id: string) => api(`/api/homework/${id}`, { method: 'DELETE' })

export async function downloadHomeworkExcel(id: string, code: string) {
  const url = URL.createObjectURL(await apiFile(`/api/homework/${id}/export`))
  const link = document.createElement('a')
  link.href = url
  link.download = `playlearn-homework-${code}.xlsx`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const homeworkLink = (code: string) => `${window.location.origin}/homework/play/${code}`

// ---------- นักเรียน ----------

export interface HomeworkInfo {
  title: string
  due_at: string
  total: number
  allow_retake: boolean
  closed: boolean
}

export interface HomeworkState {
  name: string
  total: number
  index: number
  score: number
  best: number
  done: boolean
  closed: boolean
  can_retake: boolean
}

export type HomeworkQuestion = Pick<LiveQuestion, 'question_text' | 'image_url' | 'options' | 'time_limit'>

const play = <T>(code: string, path: string, body: unknown) =>
  api<T>(`/api/homework/play/${code}/${path}`, { method: 'POST', body })

export const getHomeworkInfo = (code: string) => api<HomeworkInfo>(`/api/homework/play/${code}`)
export const startHomework = (code: string, body: { name?: string; token?: string; retake?: boolean }) =>
  play<{ token: string; state: HomeworkState }>(code, 'start', body)
export const getHomeworkQuestion = (code: string, token: string) =>
  play<{ state: HomeworkState; question?: HomeworkQuestion; remaining_ms?: number }>(code, 'question', { token })
export const answerHomework = (code: string, token: string, index: number, selected: string | null) =>
  play<{ correct: boolean; timed_out: boolean; correct_option_key?: string; state: HomeworkState }>(
    code, 'answer', { token, index, selected },
  )
