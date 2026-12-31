import { TD_PAD_PIXELS, towerTypeInfo } from '../game/towerDefense'
import type { PadState, TowerTypeId } from '../game/types'

export type TowerSize = 'small' | 'medium' | 'large'

export const TD_SHOP: TowerSize[] = ['small', 'medium', 'large']

/** ป้อมของ server ใช้รูปและชื่อของหน้าเว็บ ราคาและพลังมาจาก server */
const TOWER_ART: Record<TowerSize, TowerTypeId> = { small: 'cannon', medium: 'crystal', large: 'magic' }

export const towerType = (size: TowerSize) => towerTypeInfo(TOWER_ART[size])

/** server เก็บแค่จำนวนป้อม ตำแหน่งบนแผนที่เป็นภาพเท่านั้น จำไว้ฝั่งเครื่องผู้เล่น */
export interface LivePad extends PadState {
  stack: Record<TowerSize, number>
}

const storageKey = (playerId: number | string) => `playlearn_td_pads_${playerId}`

const total = (stack: LivePad['stack']) => stack.small + stack.medium + stack.large

/** จุดหนึ่งโชว์ป้อมที่ใหญ่สุดที่ซ้อนอยู่ พร้อมจำนวนรวม */
function toPad(stack: LivePad['stack'], index: number): LivePad {
  const biggest = [...TD_SHOP].reverse().find((size) => stack[size] > 0)
  return { index, stack, tower: biggest ? TOWER_ART[biggest] : null, count: total(stack) }
}

export function loadPads(playerId: number | string): LivePad[] {
  let saved: Partial<LivePad['stack']>[] = []
  try {
    saved = JSON.parse(sessionStorage.getItem(storageKey(playerId)) || '[]')
  } catch {
    saved = []
  }
  return TD_PAD_PIXELS.map((_, index) => toPad({ small: 0, medium: 0, large: 0, ...saved[index] }, index))
}

/** ให้จำนวนป้อมบนแผนที่ตรงกับ server ป้อมที่ไม่รู้ตำแหน่งวางบนจุดที่ว่างที่สุด */
export function syncPads(playerId: number | string, pads: LivePad[], towers: Record<TowerSize, number>): LivePad[] {
  const stacks = pads.map((pad) => ({ ...pad.stack }))
  for (const size of TD_SHOP) {
    let placed = stacks.reduce((sum, stack) => sum + stack[size], 0)
    for (; placed < towers[size]; placed += 1) {
      stacks.reduce((best, stack) => (total(stack) < total(best) ? stack : best))[size] += 1
    }
    for (; placed > towers[size]; placed -= 1) {
      stacks.find((stack) => stack[size] > 0)![size] -= 1
    }
  }
  sessionStorage.setItem(storageKey(playerId), JSON.stringify(stacks))
  return stacks.map(toPad)
}
