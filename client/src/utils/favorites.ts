const STORAGE_KEY = 'playlearn_favorite_banks'
const CHANGE_EVENT = 'playlearn:favorites-changed'

export function getFavoriteBankIds(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const ids = raw ? JSON.parse(raw) as unknown : []
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

export function toggleFavoriteBank(id: string): string[] {
  const ids = getFavoriteBankIds()
  const updated = ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated))
  window.dispatchEvent(new Event(CHANGE_EVENT))
  return updated
}

export function removeFavoriteBank(id: string): string[] {
  const updated = getFavoriteBankIds().filter((item) => item !== id)
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated))
  window.dispatchEvent(new Event(CHANGE_EVENT))
  return updated
}

export function addFavoriteChangeListener(listener: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, listener)
  window.addEventListener('storage', listener)
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener)
    window.removeEventListener('storage', listener)
  }
}
