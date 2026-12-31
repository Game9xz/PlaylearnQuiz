/** นำเข้าคำถามจากไฟล์ และคลังชุดคำถามสาธารณะ */
import { api, apiFile } from './http'

export interface PublicSet {
  set_id: number | string
  title: string
  description: string | null
  owner_name: string
  is_mine: boolean
  question_count: number
}

export interface PreviewQuestion {
  question_id: number | string
  question_text: string
  time_limit: number
  options: { option_id: number | string; option_text: string; is_correct: boolean }[]
}

export const searchPublicSets = (q: string, page: number) =>
  api<{ total: number; page_size: number; questionSets: PublicSet[] }>(
    `/api/question-sets/public?${new URLSearchParams({ q, page: String(page) })}`,
  )

export const previewSet = (id: number | string) =>
  api<{ questions: PreviewQuestion[] }>(`/api/question-sets/${id}/questions`).then((data) => data.questions)

export const copySet = (id: number | string) => api(`/api/question-sets/${id}/copy`, { method: 'POST' })

export const importQuestions = (setId: string, file: File) =>
  api<{ imported: number }>(`/api/question-sets/${setId}/import`, { method: 'POST', body: file })

/** สร้างชุดใหม่แล้วนำเข้า ถ้าไฟล์ไม่ผ่านจะลบชุดเปล่าทิ้ง */
export async function importAsNewSet(title: string, file: File) {
  const { questionSet } = await api<{ questionSet: { set_id: number | string } }>('/api/question-sets', {
    method: 'POST',
    body: { title, description: '', is_public: false },
  })
  try {
    return await importQuestions(String(questionSet.set_id), file)
  } catch (error) {
    await api(`/api/question-sets/${questionSet.set_id}`, { method: 'DELETE' }).catch(() => {})
    throw error
  }
}

export async function downloadTemplate() {
  const url = URL.createObjectURL(await apiFile('/api/question-sets/import-template'))
  const link = document.createElement('a')
  link.href = url
  link.download = 'playlearn-questions.xlsx'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
