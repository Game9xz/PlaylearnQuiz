/** API ของ super admin (server: src/admin/) */
import { api } from './http'

export type RoomStatus = 'waiting' | 'in_progress' | 'finished'
export type SetFilter = 'all' | 'public' | 'blocked'

export interface Stats {
  teachers: { total: number; suspended: number; new_last_7_days: number }
  question_sets: { total: number; public: number; blocked: number }
  rooms: { total: number; waiting: number; in_progress: number; finished: number }
  games_last_7_days: { date: string; games: number }[]
  games_by_mode: { game_mode: string; games: number }[]
}

export interface Teacher {
  user_id: string
  username: string
  email: string
  role: 'teacher' | 'student'
  is_active: boolean
  created_at: string
}

export interface TeacherDetail extends Teacher {
  question_set_count: number
  room_count: number
  last_activity_at: string | null
}

export interface AdminSet {
  set_id: string
  title: string
  is_public: boolean
  is_blocked: boolean
  created_at: string
  username: string
  question_count: number
}

export interface AdminSetDetail {
  set_id: string
  title: string
  description: string | null
  is_public: boolean
  is_blocked: boolean
  username: string
  questions: {
    question_id: string
    question_text: string
    image_url: string | null
    time_limit: number
    options: { option_key: string; option_text: string; is_correct: boolean }[]
  }[]
}

export interface AdminRoom {
  room_id: string
  room_code: string
  game_mode: string
  status: RoomStatus
  created_at: string
  host_name: string
  player_count: number
  connected_count: number
}

export interface ListParams {
  search: string
  page: number
  limit: number
}

const query = (params: object) =>
  new URLSearchParams(Object.entries(params).map(([key, value]) => [key, String(value)])).toString()

export interface AdminAccount {
  user_id: string
  username: string
  email: string
  is_active: boolean
  created_at: string
  /** แอดมินหลักจาก .env ของ server ปลดไม่ได้ */
  is_primary: boolean
}

export const listAdmins = () => api<{ admins: AdminAccount[]; can_manage: boolean }>('/api/admin/admins')

export const createAdmin = (body: { username: string; email: string; password: string; current_password: string }) =>
  api('/api/admin/admins', { method: 'POST', body })

export const removeAdmin = (id: string, current_password: string) =>
  api(`/api/admin/admins/${id}`, { method: 'DELETE', body: { current_password } })

export const getStats = () => api<Stats>('/api/admin/stats')

export const listTeachers = (params: ListParams) =>
  api<{ total: number; users: Teacher[] }>(`/api/admin/users?${query(params)}`)

export const getTeacher = (id: string) => api<{ user: TeacherDetail }>(`/api/admin/users/${id}`)

export const setTeacherStatus = (id: string, is_active: boolean, reason: string) =>
  api<{ ended_games: number; closed_rooms: number }>(`/api/admin/users/${id}/status`, {
    method: 'PATCH',
    body: { is_active, reason: reason || undefined },
  })

export const deleteUser = (id: string, reason: string) =>
  api(`/api/admin/users/${id}`, { method: 'DELETE', body: { reason: reason || undefined } })

export const listSets = (params: ListParams & { filter: SetFilter }) =>
  api<{ total: number; question_sets: AdminSet[] }>(`/api/admin/question-sets?${query(params)}`)

export const getSet = (id: string) => api<{ questionSet: AdminSetDetail }>(`/api/admin/question-sets/${id}`)

export const setSetBlocked = (id: string, is_blocked: boolean, reason: string) =>
  api(`/api/admin/question-sets/${id}/block`, { method: 'PATCH', body: { is_blocked, reason: reason || undefined } })

export const listRooms = (params: ListParams & { status: RoomStatus | 'all' }) =>
  api<{ total: number; rooms: AdminRoom[] }>(`/api/admin/rooms?${query(params)}`)

export const closeRoom = (code: string, reason: string) =>
  api<{ game_ended: boolean }>(`/api/admin/rooms/${code}/close`, {
    method: 'PATCH',
    body: { reason: reason || undefined },
  })
