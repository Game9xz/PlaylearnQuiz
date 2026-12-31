import type { Standing } from '../api/rooms'

const UNITS: Record<string, string> = { racing: 'เมตร', gold_quest: 'ทอง', coop_boss: 'ดาเมจ' }

/** หน่วยคะแนนตามโหมดของ server ไม่มี = คะแนน */
export const scoreUnit = (mode: string): string | undefined => UNITS[mode]

/** ผลจบเกม tower defense: บอกที่มาของคะแนน โหมดอื่นคืนแถวเดิม */
export const towerNote = (row: Standing): Standing => (
  row.base_hp === undefined ? row : { ...row, note: `🏰 ${row.base_hp} · ⚔️ ${row.damage_dealt}` }
)
