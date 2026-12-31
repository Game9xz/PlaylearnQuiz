import type { Ally, SceneState } from '../game/types'
import { toRacer } from './race'

export interface Boss {
  hp: number
  max_hp: number
  /** มีเฉพาะตอนจบเกม */
  defeated?: boolean
}

/** ทีม EMBER / WAVE เป็นของตกแต่ง server ไม่มีระบบทีม */
export function toAlly(roomPlayerId: number | string, name: string, isCurrent = false): Ally {
  return {
    id: String(roomPlayerId),
    name,
    avatar: toRacer(roomPlayerId, name, 0, 1).avatar,
    team: Number(roomPlayerId) % 2 === 0 ? 'ember' : 'wave',
    isCurrent,
  }
}

/** ข้อมูลฉากบอส shot เพิ่มทุกครั้งที่มีการโจมตี เพื่อเล่นแอนิเมชันใหม่ */
export function bossSceneState(
  allies: Ally[],
  hit: { shot: number; damage: number } | null,
): Pick<SceneState, 'allies' | 'feedback' | 'barrageTick' | 'currentIndex'> {
  return {
    allies,
    feedback: hit ? { correct: true, text: '' } : null,
    // กระสุน 2-6 นัดตามความแรง
    barrageTick: hit ? Math.max(2, Math.min(6, 2 + Math.floor(hit.damage / 12))) : 0,
    currentIndex: hit?.shot ?? 0,
  }
}
