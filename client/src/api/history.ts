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
