import type { TdTower } from '../game/scenes/tdPhaserScene'
import { towerTypeInfo } from '../game/towerDefense'
import type { TowerTypeId } from '../game/types'

export type TowerSize = 'small' | 'medium' | 'large'

export const TD_SHOP: TowerSize[] = ['small', 'medium', 'large']

/** ป้อมที่ server เก็บ ตำแหน่งเป็นเลขช่องบนแมพ */
export interface LiveTower {
  tile: number
  type: TowerSize
  level: number
}

/** ป้อมของ server ใช้รูปและชื่อของหน้าเว็บ ราคาและพลังมาจาก server */
const TOWER_ART: Record<TowerSize, TowerTypeId> = { small: 'cannon', medium: 'crystal', large: 'magic' }

export const towerType = (size: TowerSize) => towerTypeInfo(TOWER_ART[size])

export const toSceneTower = (tower: LiveTower): TdTower => ({ tile: tower.tile, id: TOWER_ART[tower.type], level: tower.level })

export const LEVEL_NAMES = ['I', 'II', 'III']
