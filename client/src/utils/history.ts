export interface GameHistoryEntry {
  id: string
  title: string
  mode: string
  hostName: string
  playerCount: number
  startedAt: number
}

const STORAGE_KEY = 'playlearn_game_history'

export function getGameHistory(): GameHistoryEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const entries = raw ? JSON.parse(raw) as GameHistoryEntry[] : []
    return entries.sort((a, b) => b.startedAt - a.startedAt)
  } catch {
    return []
  }
}

export function addGameHistory(entry: Omit<GameHistoryEntry, 'id'>): GameHistoryEntry {
  const saved: GameHistoryEntry = {
    ...entry,
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
  }
  const all = getGameHistory()
  all.unshift(saved)
  localStorage.setItem(STORAGE_KEY, JSON.stringify(all))
  return saved
}
