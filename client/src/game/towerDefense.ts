import type { TowerTypeId, TowerTypeInfo } from './types'

export const TD_MAP_WIDTH_PX = 1024
export const TD_MAP_HEIGHT_PX = 576
/** แมพแบ่งเป็นช่อง วางป้อมได้ช่องละ 1 อัน เลขช่อง = แถว x TD_COLS + คอลัมน์ */
export const TD_COLS = 16
export const TD_ROWS = 9

/** โฟลเดอร์ภาพของโหมดนี้ (public/game-art/tower defend) */
export const TD_ART = '/game-art/tower%20defend'

/** เส้นทางเดินของมอนสเตอร์ (พิกเซลบนภาพแมพ) เข้าจากซ้าย ออกข้างล่าง */
export const TD_PATH_PIXELS: [number, number][] = [
  [-48, 416],
  [230, 416],
  [268, 402],
  [289, 364],
  [289, 160],
  [302, 124],
  [334, 102],
  [372, 96],
  [812, 96],
  [846, 108],
  [861, 134],
  [864, 172],
  [864, 624],
]

/** ช่องหญ้าว่างที่วางป้อมได้ ไม่รวมถนน น้ำ สะพาน หิน ต้นไม้  [แถว, คอลัมน์ที่ว่าง] */
const BUILD_ROWS: [number, number[]][] = [
  [1, [1, 3]],
  [2, [2, 3, 5, 9, 10, 11, 12, 14]],
  [3, [2, 3, 5, 10, 11, 12, 14, 15]],
  [4, [1, 2, 3, 5]],
  [5, [1, 2, 3, 5, 10, 11, 14]],
  [6, [5, 10, 11, 12, 14]],
  [7, [1, 4, 5, 10, 11, 12]],
]
export const TD_BUILD_TILES = BUILD_ROWS.flatMap(([row, cols]) => cols.map((col) => row * TD_COLS + col))

export const TD_MAX_LEVEL = 3

/** ภาพป้อมตามเลเวล ชุดภาพ: 0 หน้าไม้, 1 เวทมนตร์, 2 ไฟ */
const ART_SET: Record<TowerTypeId, number> = { cannon: 0, crystal: 2, magic: 1 }

export const towerSprite = (id: TowerTypeId, level = 1) => `${TD_ART}/td-tower-${ART_SET[id]}-${level}.png`
export const towerBullet = (id: TowerTypeId) => `${TD_ART}/td-bullet-${ART_SET[id]}.png`

/** ดาเมจและระยะยิงเป็นแค่ภาพในฉาก ผลจริง server ตัดสิน */
const tower = (id: TowerTypeId, name: string, damage: number, range: number): TowerTypeInfo => (
  { id, name, damage, range, sprite: towerSprite(id), bullet: towerBullet(id) }
)

export const TD_TOWER_TYPES: TowerTypeInfo[] = [
  tower('cannon', 'หน้าไม้', 10, 2.5),
  tower('crystal', 'ไฟ', 20, 3.5),
  tower('magic', 'เวทมนตร์', 35, 4.5),
]

export function towerTypeInfo(id: TowerTypeId): TowerTypeInfo {
  return TD_TOWER_TYPES.find((tower) => tower.id === id) ?? TD_TOWER_TYPES[0]
}

/** เวลาวางป้อมต่อรอบ (วินาที) */
export const TD_PLACEMENT_SECONDS = 15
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
