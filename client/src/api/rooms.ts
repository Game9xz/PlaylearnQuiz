import { api } from './http'
import type { ReactNode } from 'react'

export interface Option {
  option_key: 'A' | 'B' | 'C' | 'D'
  option_text: string
}

export interface LiveQuestion {
  session_question_id: number | string
  question_order: number
  question_text: string
  image_url: string | null
  options: Option[]
  time_limit: number
  started_at: string | null
  /** classic: มีค่าเมื่อข้อปิดแล้ว */
  closed_at?: string | null
  /** มีเฉพาะตอนต่อกลับเข้ามาระหว่างข้อ */
  remaining_ms?: number
  already_answered?: boolean
}

export interface RoomPlayer {
  room_player_id: number | string
  player_name: string
  connection_status: string
  avatar?: string | null
}

export interface Standing {
  room_player_id: number | string
  player_name: string
  total_score: number
  rank: number
  /** ข้อความเสริมใต้ชื่อ */
  note?: ReactNode
  /** เฉพาะ tower defense */
  base_hp?: number
  damage_dealt?: number
}

export interface RoomInfo {
  room_code: string
  game_mode: string
  status: 'waiting' | 'in_progress' | 'finished'
  show_answer?: boolean
  /** classic: ไปข้อถัดไปเองหลังกี่วินาที (null = ครูกดเอง) */
  auto_next_seconds?: number | null
}

export interface PlayerSession {
  code: string
  roomPlayerId: number | string
  sessionToken: string
  name: string
}

export const createRoom = (body: { set_id: string; game_mode: 'classic' | 'racing' | 'gold_quest' | 'coop_boss' | 'tower_defense'; shuffle_questions: boolean; game_minutes?: number; show_answer?: boolean; auto_next_seconds?: number | null }) =>
  api<{ room: RoomInfo }>('/api/rooms', { method: 'POST', body }).then((data) => data.room)

export const getRoom = (code: string) =>
  api<{ room: RoomInfo }>(`/api/rooms/${code}`).then((data) => data.room)

export const getPlayers = (code: string) =>
  api<{ players: RoomPlayer[] }>(`/api/rooms/${code}/players`).then((data) => data.players)

export const kickPlayer = (code: string, roomPlayerId: number | string) =>
  api(`/api/rooms/${code}/players/${roomPlayerId}`, { method: 'DELETE' })

export const startGame = (code: string) => api(`/api/rooms/${code}/start`, { method: 'POST' })

export const getSessionQuestions = (code: string) =>
  api<{ questions: LiveQuestion[] }>(`/api/rooms/${code}/session/questions`).then((data) => data.questions)

/** อันดับกลางเกมและเวลาเกมที่เหลือ (ครูเท่านั้น) */
export const getLiveStandings = (code: string) =>
  api<{ game_remaining_ms: number; players: (Omit<Standing, 'rank'> & { wave?: number; hp?: number })[] }>(`/api/rooms/${code}/session/standings`)

export const finishGame = (code: string) =>
  api(`/api/rooms/${code}/status`, { method: 'PATCH', body: { status: 'finished' } })

export async function joinRoom(code: string, name: string): Promise<PlayerSession> {
  const data = await api<{ player: { room_player_id: number | string; player_name: string }; session_token: string }>(
    '/api/rooms/join',
    { method: 'POST', body: { room_code: code, player_name: name } },
  )
  return {
    code,
    roomPlayerId: data.player.room_player_id,
    sessionToken: data.session_token,
    name: data.player.player_name,
  }
}
