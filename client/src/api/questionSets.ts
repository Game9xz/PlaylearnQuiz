import { api, assetUrl } from './http'
import type { Question, QuestionBank } from '../types'

export const DEFAULT_COVER = 'linear-gradient(135deg,#00d2d3,#01a3a4)'
/** รูปหน้าปกที่เคยเก็บในเครื่องก่อน server รองรับ อัปโหลดขึ้นไปแล้วลบทิ้ง */
const COVERS_KEY = 'playlearn_set_covers'
const KEYS = ['A', 'B', 'C', 'D'] as const

interface ServerSet {
  set_id: number | string
  title: string
  description: string | null
  is_public: boolean
  is_blocked?: boolean
  cover_url?: string | null
  updated_at: string
}

interface ServerQuestion {
  question_id: number | string
  question_text: string
  image_url: string | null
  time_limit: number
  options: { option_id: number | string; option_text: string; is_correct: boolean }[]
}

function readCovers(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(COVERS_KEY) || '{}')
  } catch {
    return {}
  }
}

/** ค่าที่หน้าเว็บใช้เป็น background-image */
export const coverStyle = (url?: string | null) => (url ? `url("${assetUrl(url)}")` : DEFAULT_COVER)
const coverImage = (cover?: string) => cover?.match(/^url\("(.+)"\)$/)?.[1]

/** ย่อก่อนอัปโหลด server รับไม่เกิน 2 MB และหน้าปกแสดงเล็ก */
async function shrinkImage(src: string): Promise<Blob> {
  const image = await createImageBitmap(await (await fetch(src)).blob())
  const scale = Math.min(1, 800 / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.width * scale)
  canvas.height = Math.round(image.height * scale)
  const context = canvas.getContext('2d')!
  // JPEG ไม่มีพื้นโปร่งใส
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('ย่อรูปไม่สำเร็จ'))), 'image/jpeg', 0.85))
}

const uploadCover = async (setId: string, src: string) =>
  api<{ image_url: string }>(`/api/question-sets/${setId}/cover`, { method: 'PUT', body: await shrinkImage(src) })

/** ย้ายหน้าปกเก่าในเครื่องขึ้น server ครั้งเดียว พลาดก็ยังเก็บไว้ลองใหม่รอบหน้า */
async function moveLocalCover(setId: string, serverUrl: string | null | undefined): Promise<string> {
  const covers = readCovers()
  const src = coverImage(covers[setId])
  let url = serverUrl
  try {
    if (!url && src) url = (await uploadCover(setId, src)).image_url
    if (covers[setId] !== undefined) {
      delete covers[setId]
      localStorage.setItem(COVERS_KEY, JSON.stringify(covers))
    }
  } catch {
    return covers[setId] ?? DEFAULT_COVER
  }
  return coverStyle(url)
}

const toQuestion = (q: ServerQuestion): Question => ({
  id: String(q.question_id),
  text: q.question_text,
  image: assetUrl(q.image_url),
  timeLimit: q.time_limit,
  type: 'multiple-choice',
  answers: q.options.map((o) => ({ id: String(o.option_id), text: o.option_text, correct: o.is_correct })),
})

export async function fetchBanks(author: string): Promise<QuestionBank[]> {
  const { questionSets } = await api<{ questionSets: ServerSet[] }>('/api/question-sets')
  return Promise.all(
    questionSets.map(async (set) => {
      const { questions } = await api<{ questions: ServerQuestion[] }>(`/api/question-sets/${set.set_id}/questions`)
      return {
        id: String(set.set_id),
        title: set.title,
        description: set.description ?? '',
        author,
        isPublic: set.is_public,
        blocked: set.is_blocked,
        plays: 0,
        cover: await moveLocalCover(String(set.set_id), set.cover_url),
        editedAt: Date.parse(set.updated_at),
        questions: questions.map(toQuestion),
      }
    }),
  )
}

/** คืนข้อความแจ้งถ้าชุดคำถามมีข้อที่ server ไม่รับ */
export function validateBank(bank: QuestionBank): string | null {
  if (bank.title.trim().length > 150) return 'ชื่อชุดคำถามยาวเกิน 150 ตัวอักษร'
  for (const [index, q] of bank.questions.entries()) {
    const label = `ข้อ ${index + 1}`
    if (!q.text.trim()) return `${label}: ยังไม่ได้พิมพ์คำถาม`
    if (q.type === 'fill-blank') return `${label}: ยังไม่รองรับแบบเติมคำ`
    if (q.answers.length !== 4 || q.answers.some((a) => !a.text.trim())) return `${label}: ต้องมีตัวเลือกครบ 4 ข้อ`
    if (q.answers.filter((a) => a.correct).length !== 1) return `${label}: ต้องมีคำตอบที่ถูก 1 ข้อ`
    if (!Number.isInteger(q.timeLimit) || q.timeLimit < 5 || q.timeLimit > 300) return `${label}: เวลาต้องอยู่ระหว่าง 5–300 วินาที`
  }
  return null
}

const toBody = (q: Question) => ({
  question_text: q.text.trim(),
  time_limit: q.timeLimit,
  options: q.answers.map((a, i) => ({ option_key: KEYS[i], option_text: a.text.trim(), is_correct: a.correct })),
})

/**
 * บันทึกชุดคำถาม: previous = ของเดิมบน server (undefined = สร้างใหม่)
 * onProgress ได้ id จาก server ทันทีที่สร้าง กดบันทึกซ้ำหลังพลาดกลางทางจะไม่สร้างซ้ำ
 */
export async function pushBank(
  bank: QuestionBank,
  previous: QuestionBank | undefined,
  onProgress?: (bank: QuestionBank) => void,
): Promise<string> {
  const body = { title: bank.title.trim(), description: bank.description.trim(), is_public: bank.isPublic }
  let id = previous?.id
  if (id) {
    await api(`/api/question-sets/${id}`, { method: 'PUT', body })
  } else {
    const data = await api<{ questionSet: ServerSet }>('/api/question-sets', { method: 'POST', body })
    id = String(data.questionSet.set_id)
  }

  const current: QuestionBank = { ...bank, id, questions: [...bank.questions] }
  onProgress?.({ ...current })

  const old = new Map((previous?.questions ?? []).map((q) => [q.id, q]))
  const kept = new Set(bank.questions.map((q) => q.id))
  for (const q of old.values()) {
    if (!kept.has(q.id)) await api(`/api/question-sets/${id}/questions/${q.id}`, { method: 'DELETE' })
  }

  for (const [index, q] of bank.questions.entries()) {
    const before = old.get(q.id)
    let questionId = q.id
    if (!before) {
      const data = await api<{ question: ServerQuestion }>(`/api/question-sets/${id}/questions`, { method: 'POST', body: toBody(q) })
      questionId = String(data.question.question_id)
      current.questions[index] = { ...q, id: questionId }
      onProgress?.({ ...current, questions: [...current.questions] })
    } else if (JSON.stringify(toBody(q)) !== JSON.stringify(toBody(before))) {
      await api(`/api/question-sets/${id}/questions/${q.id}`, { method: 'PUT', body: toBody(q) })
    }

    const imagePath = `/api/question-sets/${id}/questions/${questionId}/image`
    if (q.image && q.image !== before?.image) {
      // ใช้ได้ทั้ง data URL (รูปใหม่) และ URL จาก server (คัดลอก/รวมชุด)
      const blob = await (await fetch(q.image)).blob()
      await api(imagePath, { method: 'PUT', body: blob })
    } else if (!q.image && before?.image) {
      await api(imagePath, { method: 'DELETE' })
    }
  }

  // ใช้ได้ทั้งรูปใหม่ (data URL) และ URL จาก server (รวมชุด)
  if (bank.cover !== previous?.cover) {
    const src = coverImage(bank.cover)
    if (src) await uploadCover(id, src)
    else if (coverImage(previous?.cover)) await api(`/api/question-sets/${id}/cover`, { method: 'DELETE' })
  }

  return id
}

export const removeBank = (id: string) => api(`/api/question-sets/${id}`, { method: 'DELETE' })
