import { BLOOK_SKINS } from '../data/mockData'

const STORAGE_PREFIX = 'playlearn_blooks_'
const SELECTED_PREFIX = 'playlearn_selected_blook_'
const CHANGE_EVENT = 'playlearn:blooks-changed'
const DEFAULT_OWNED = ['Fox', 'Panda']

export function getOwnedBlookIds(userId: string): string[] {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${userId}`)
    const saved = raw ? JSON.parse(raw) as unknown : DEFAULT_OWNED
    if (!Array.isArray(saved)) return DEFAULT_OWNED
    return Array.from(new Set([...DEFAULT_OWNED, ...saved.filter((id): id is string => typeof id === 'string')]))
  } catch {
    return DEFAULT_OWNED
  }
}

export function addOwnedBlook(userId: string, blookId: string): void {
  const owned = getOwnedBlookIds(userId)
  if (!BLOOK_SKINS.some((skin) => skin.id === blookId)) throw new Error('ไม่พบสกินนี้')
  if (owned.includes(blookId)) return
  localStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify([...owned, blookId]))
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

export function getSelectedBlookId(userId: string): string {
  try {
    const selected = localStorage.getItem(`${SELECTED_PREFIX}${userId}`)
    return selected && getOwnedBlookIds(userId).includes(selected) ? selected : DEFAULT_OWNED[0]
  } catch {
    return DEFAULT_OWNED[0]
  }
}

export function selectBlook(userId: string, blookId: string): void {
  if (!getOwnedBlookIds(userId).includes(blookId)) throw new Error('ยังไม่ได้เป็นเจ้าของสกินนี้')
  localStorage.setItem(`${SELECTED_PREFIX}${userId}`, blookId)
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

export function addBlookChangeListener(listener: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, listener)
  window.addEventListener('storage', listener)
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener)
    window.removeEventListener('storage', listener)
  }
}
