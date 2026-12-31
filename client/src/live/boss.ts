import type { Ally, EngineState } from '../game/types'
import { coopBarrageCount } from '../game/rules'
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
): Pick<EngineState, 'allies' | 'feedback' | 'barrageTick' | 'currentIndex'> {
  return {
    allies,
    feedback: hit ? { correct: true, text: '' } : null,
    barrageTick: hit ? coopBarrageCount(hit.damage) : 0,
    currentIndex: hit?.shot ?? 0,
  }
}
