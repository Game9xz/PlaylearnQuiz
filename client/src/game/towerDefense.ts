import type { TowerTypeId, TowerTypeInfo } from './types'

export const TD_MAP_WIDTH_PX = 1672
export const TD_MAP_HEIGHT_PX = 941
export const TD_MAP_WORLD_HEIGHT = 10.4
export const TD_REF_WORLD_HEIGHT = 9.0
export const TD_SCALE = TD_MAP_WORLD_HEIGHT / TD_REF_WORLD_HEIGHT

export const TD_WORLD_WIDTH = TD_MAP_WORLD_HEIGHT * (TD_MAP_WIDTH_PX / TD_MAP_HEIGHT_PX)

/** เส้นทางเดินของมอนสเตอร์ (พิกเซลบนภาพ tower defend.png) */
export const TD_PATH_PIXELS: [number, number][] = [
  [230, 585],
  [230, 418],
  [715, 418],
  [715, 300],
  [1265, 300],
  [1265, 585],
  [420, 585],
]

/** จุดวางป้อม 6 จุด */
export const TD_PAD_PIXELS: [number, number][] = [
  [351, 523],
  [490, 547],
  [890, 547],
  [816, 384],
  [1143, 392],
  [1470, 523],
]

export const TD_TOWER_TYPES: TowerTypeInfo[] = [
  { id: 'cannon', name: 'ปืนใหญ่', cost: 50, damage: 10, sprite: '/game-art/td-tower-0.png', bullet: '/game-art/td-bullet-0.png' },
  { id: 'crystal', name: 'คริสตัล', cost: 100, damage: 20, sprite: '/game-art/td-tower-1.png', bullet: '/game-art/td-bullet-1.png' },
  { id: 'magic', name: 'เวทมนตร์', cost: 150, damage: 35, sprite: '/game-art/td-tower-2.png', bullet: '/game-art/td-bullet-2.png' },
  { id: 'dragon-fire', name: 'ไฟมังกร', cost: 250, damage: 60, sprite: '/game-art/td-tower-3.png', bullet: '/game-art/td-bullet-3.png' },
]

export function towerTypeInfo(id: TowerTypeId): TowerTypeInfo {
  return TD_TOWER_TYPES.find((tower) => tower.id === id) ?? TD_TOWER_TYPES[0]
}

/** กติกา: ตอบครบทุก 3 ข้อ → ได้เหรียญข้อที่ตอบถูก → วางป้อม → wave */
export const TD_ROUND_SIZE = 3
/** เวลาวางป้อมต่อรอบ (วินาที) */
export const TD_PLACEMENT_SECONDS = 15
/** เหรียญที่ได้ต่อข้อที่ตอบถูก (สรุปตอนจบรอบ) */
export const TD_COINS_PER_CORRECT = 50

export interface TdWaveConfig {
  count: number
  hp: number
  speedPerSecond: number
}

/** ค่าของแต่ละ wave: มอน 5–10 ตัว เพิ่มตามลำดับ wave */
export function tdWaveConfig(wave: number): TdWaveConfig {
  const count = Math.min(10, 4 + Math.max(1, wave))
  const hp = 60 + Math.min(wave, 8) * 10
  const speedPerSecond = (0.018 + Math.min(wave, 8) * 0.001) * 60
  return { count, hp, speedPerSecond }
}
