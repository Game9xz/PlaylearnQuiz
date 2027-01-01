import { createElement, Fragment } from 'react'
import type { Standing } from '../api/rooms'
import Icon from '../components/Icon'

const UNITS: Record<string, string> = { racing: 'เมตร', gold_quest: 'ทอง', coop_boss: 'ดาเมจ' }

/** หน่วยคะแนนตามโหมดของ server ไม่มี = คะแนน */
export const scoreUnit = (mode: string): string | undefined => UNITS[mode]

/** ผลจบเกม tower defense: บอกที่มาของคะแนน โหมดอื่นคืนแถวเดิม */
export const towerNote = (row: Standing): Standing => (
  row.base_hp === undefined ? row : { ...row, note: createElement(Fragment, null, createElement(Icon, { name: 'castle' }), ` ${row.base_hp} · `, createElement(Icon, { name: 'swords' }), ` ${row.damage_dealt}`) }
)
