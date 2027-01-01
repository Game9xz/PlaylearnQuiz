import type { SceneState } from '../game/types'

export interface Boss {
  hp: number
  max_hp: number
  /** มีเฉพาะตอนจบเกม */
  defeated?: boolean
}

/** ข้อมูลฉากบอส shot เพิ่มทุกครั้งที่มีการโจมตี เพื่อเล่นแอนิเมชันใหม่ */
export function bossSceneState(
  hit: { shot: number; damage: number } | null,
): Pick<SceneState, 'feedback' | 'barrageTick' | 'currentIndex'> {
  return {
    feedback: hit ? { correct: true, text: '' } : null,
    // กระสุน 2-6 นัดตามความแรง
    barrageTick: hit ? Math.max(2, Math.min(6, 2 + Math.floor(hit.damage / 12))) : 0,
    currentIndex: hit?.shot ?? 0,
  }
}
