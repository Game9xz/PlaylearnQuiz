import { api, errorMessage, getToken } from '../api/http'
import { usesServerBanks } from './questionBanks'

/* ครู: รายการโปรดอยู่บน server (ใช้ได้ข้ามเครื่อง)  นักเรียนและผู้ที่ไม่ได้ login: เก็บในเครื่อง */
const STORAGE_KEY = 'playlearn_favorite_banks'
const CHANGE_EVENT = 'playlearn:favorites-changed'

export interface FavoriteSet {
  set_id: number | string
  title: string
  description: string | null
  cover_url: string | null
  owner_name: string
  is_mine: boolean
  question_count: number
  favorited_at: string
}

/** ผูกกับ token กันรายการของบัญชีก่อนหน้าค้างมาแสดง */
let server: { token: string | null; ids: string[]; sets: FavoriteSet[] | null; error: string } =
  { token: null, ids: [], sets: null, error: '' }
/** นับการกดหัวใจ ผลโหลดที่เก่ากว่าการกดล่าสุดต้องทิ้ง */
let version = 0
let loading = false
/** ส่งคำสั่งทีละอันตามลำดับที่กด กดรัวๆ ผลสุดท้ายจะตรงกับหน้าจอ */
let queue: Promise<unknown> = Promise.resolve()

const emit = () => window.dispatchEvent(new Event(CHANGE_EVENT))

function current() {
  const token = getToken()
  if (server.token !== token) server = { token, ids: [], sets: null, error: '' }
  return server
}

async function load(): Promise<void> {
  if (loading) return
  loading = true
  const state = current()
  const startedAt = version
  try {
    await queue
    const { questionSets } = await api<{ questionSets: FavoriteSet[] }>('/api/question-sets/favorites')
    if (state === current() && startedAt === version) {
      state.sets = questionSets
      state.ids = questionSets.map((set) => String(set.set_id))
      state.error = ''
      emit()
    }
  } catch (error) {
    if (state === current()) {
      state.error = errorMessage(error)
      emit()
    }
  } finally {
    loading = false
  }
  // มีการกดหรือเปลี่ยนบัญชีระหว่างโหลด โหลดใหม่
  if (usesServerBanks() && (state !== current() || startedAt !== version)) await load()
}

function readLocal(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const ids = raw ? JSON.parse(raw) as unknown : []
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

export function getFavoriteBankIds(): string[] {
  return usesServerBanks() ? current().ids : readLocal()
}

/** เฉพาะครู: sets = null ระหว่างโหลดครั้งแรก */
export function getFavoriteSets(): { sets: FavoriteSet[] | null; error: string } {
  const { sets, error } = current()
  return { sets, error }
}

/** เปลี่ยนบนหน้าจอทันที ถ้า server ไม่รับจะโหลดของจริงกลับมาและเรียก onError */
export function toggleFavoriteBank(id: string, onError: (message: string) => void): string[] {
  const ids = getFavoriteBankIds()
  const adding = !ids.includes(id)
  const updated = adding ? [...ids, id] : ids.filter((item) => item !== id)

  if (!usesServerBanks()) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated))
    emit()
    return updated
  }

  const state = current()
  version += 1
  state.ids = updated
  if (!adding && state.sets) state.sets = state.sets.filter((set) => String(set.set_id) !== id)
  emit()

  queue = queue
    .then(() => api(`/api/question-sets/${id}/favorite`, { method: adding ? 'PUT' : 'DELETE' }))
    .then(
      // ชุดที่เพิ่งเพิ่มยังไม่มีรายละเอียด โหลดใหม่ (ไม่ return เพราะ load รอ queue)
      () => { if (adding) void load() },
      (error) => {
        onError(errorMessage(error))
        void load()
      },
    )
  return updated
}

/** ฟังการเปลี่ยนแปลง และโหลดของครูจาก server ใหม่ทุกครั้งที่เปิดหน้า */
export function addFavoriteChangeListener(listener: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, listener)
  window.addEventListener('storage', listener)
  if (usesServerBanks()) void load()
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener)
    window.removeEventListener('storage', listener)
  }
}
