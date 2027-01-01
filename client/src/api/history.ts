/** ประวัติเกมของครู (server: routes/export.routes.ts) */
import { api, apiFile } from './http'

export interface ServerGame {
  room_code: string
  game_mode: string
  set_title: string
  started_at: string
  ended_at: string | null
  total_players: number
}

/** server ส่งมาเฉพาะ 10 เกมล่าสุด */
export const getServerHistory = () => api<{ games: ServerGame[] }>('/api/rooms/history').then((data) => data.games)

export async function downloadGameExcel(code: string) {
  const url = URL.createObjectURL(await apiFile(`/api/rooms/${code}/export`))
  const link = document.createElement('a')
  link.href = url
  link.download = `playlearn-${code}.xlsx`
  link.click()
  // รอให้เบราว์เซอร์เริ่มดาวน์โหลดก่อนค่อยคืนหน่วยความจำ
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export interface ReportPlayer {
  room_player_id: number | string
  player_name: string
  avatar: string | null
  total_score: number
  final_rank: number | null
  correct: number
  incorrect: number
}

export interface GameReport {
  room_code: string
  game_mode: string
  set_title: string
  started_at: string
  players: ReportPlayer[]
}

export const getGameReport = (code: string) => api<GameReport>(`/api/rooms/${code}/report`)

/** ลบห้องและผลเกมถาวร */
export const deleteGameHistory = (code: string) => api(`/api/rooms/${code}/history`, { method: 'DELETE' })
