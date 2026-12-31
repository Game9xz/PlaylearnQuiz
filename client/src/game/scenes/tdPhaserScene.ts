import Phaser from 'phaser'
import {
  TD_MAP_HEIGHT_PX,
  TD_MAP_WIDTH_PX,
  TD_PATH_PIXELS,
  TD_PAD_PIXELS,
  TD_SCALE,
  TD_TOWER_TYPES,
  tdWaveConfig,
  towerTypeInfo,
} from '../towerDefense'
import { STAGE_H, STAGE_W, unitsToPx } from '../stageMath'
import type { EngineState, TowerTypeId } from '../types'

/** ค่าที่ฉากใช้จริง เกมออนไลน์ไม่มี EngineState ครบ */
export interface TdSceneState extends Pick<EngineState, 'pads' | 'waveToken' | 'wave' | 'awaitingClear'> {
  /**
   * ผลที่ server ตัดสินแล้วของระลอกล่าสุด: ดาเมจที่ฐานโดน และแรงของศัตรู
   * ไม่ส่ง = ผลขึ้นกับการยิงในฉาก (ตัวจำลองในเครื่อง)
   */
  verdict?: { damage: number; enemyPower: number }
}

export interface TdBridge {
  getState: () => TdSceneState
  /** damage = ส่วนของความเสียหายที่มอนตัวนี้ถือมา (เกมออนไลน์) */
  onLeak: (damage?: number) => void
  onPadTap: (index: number) => void
  onMonstersChange: (count: number) => void
}

const BG_KEY = '/game-art/tower-defend.png'
const CASTLE_KEY = '/game-art/castle.png'
const TOWER_KEYS = TD_TOWER_TYPES.map((tower) => tower.sprite)
const BULLET_KEYS = TD_TOWER_TYPES.map((tower) => tower.bullet)
const MONSTER_KEYS = Array.from({ length: 6 }, (_, i) => `/game-art/td-mon-${i}.png`)

const SX = STAGE_W / TD_MAP_WIDTH_PX
const SY = STAGE_H / TD_MAP_HEIGHT_PX

const PATH = TD_PATH_PIXELS.map(([x, y]) => ({ x: x * SX, y: y * SY }))
const PADS = TD_PAD_PIXELS.map(([x, y]) => ({ x: x * SX, y: y * SY }))

const PATH_SEGMENTS: { a: { x: number; y: number }; b: { x: number; y: number }; len: number; start: number }[] = []
let PATH_TOTAL = 0
for (let i = 0; i < PATH.length - 1; i += 1) {
  const a = PATH[i]
  const b = PATH[i + 1]
  const len = Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y)
  PATH_SEGMENTS.push({ a, b, len, start: PATH_TOTAL })
  PATH_TOTAL += len
}
const PATH_END = PATH[PATH.length - 1]

/** เกมออนไลน์: มอนที่ต้องไม่รอดจะตายก่อนถึงตรงนี้ของเส้นทาง */
const DEATH_LINE = 0.9
const ARMOR_SCALE = 1.25
const ARMOR_COLOR = 0xcbd5e1
const TOWER_RANGE = 210
const FIRE_COOLDOWN = 620
const MONSTER_SPEED_MULT = 36
const MONSTER_HEIGHT = unitsToPx(1.0 * TD_SCALE)
const TOWER_HEIGHT = unitsToPx(1.5 * TD_SCALE)
const BULLET_HEIGHT = unitsToPx(0.6 * TD_SCALE)
const CASTLE_HEIGHT = unitsToPx(1.7 * TD_SCALE)

function pointAtDistance(distance: number): { x: number; y: number } {
  if (distance <= 0) return { ...PATH[0] }
  for (const segment of PATH_SEGMENTS) {
    if (distance <= segment.start + segment.len) {
      const t = (distance - segment.start) / segment.len
      return {
        x: segment.a.x + (segment.b.x - segment.a.x) * t,
        y: segment.a.y + (segment.b.y - segment.a.y) * t,
      }
    }
  }
  return { ...PATH_END }
}

interface TowerEntry {
  index: number
  id: TowerTypeId
  sprite: Phaser.GameObjects.Image
  label: Phaser.GameObjects.Text
  count: number
  nextFire: number
}

class TdScene extends Phaser.Scene {
  private bridge!: TdBridge
  private towerEntries: TowerEntry[] = []
  private monsters: Phaser.GameObjects.Image[] = []
  private lastWaveToken = 0
  private reportedCount = -1
  private ready = false

  constructor() {
    super('td')
  }

  init(): void {
    this.towerEntries = []
    this.monsters = []
    this.lastWaveToken = 0
    this.reportedCount = -1
    this.ready = false
  }

  preload(): void {
    // bridge ถูกส่งผ่าน game.tdBridge (กำหนดหลังสร้าง instance) เพื่อความชัวร์ใน StrictMode
    this.bridge = (this.game as unknown as { tdBridge: TdBridge }).tdBridge
    this.load.image(BG_KEY, BG_KEY)
    this.load.image(CASTLE_KEY, CASTLE_KEY)
    TOWER_KEYS.forEach((key) => this.load.image(key, key))
    BULLET_KEYS.forEach((key) => this.load.image(key, key))
    MONSTER_KEYS.forEach((key) => this.load.image(key, key))
  }

  create(): void {
    const bg = this.add.image(STAGE_W / 2, STAGE_H / 2, BG_KEY)
    bg.setDisplaySize(STAGE_W, STAGE_H)
    bg.setDepth(-10)

    const castle = this.add.image(PATH_END.x, PATH_END.y, CASTLE_KEY)
    castle.setDisplaySize(castle.width * (CASTLE_HEIGHT / castle.height), CASTLE_HEIGHT)
    castle.setOrigin(0.5, 0.85)
    castle.setDepth(4)

    PADS.forEach((pad, index) => {
      const ring = this.add.circle(pad.x, pad.y, 34, 0x2b3a55, 0.28)
      ring.setStrokeStyle(3, 0xffffff, 0.5)
      ring.setDepth(2)
      const zone = this.add.zone(pad.x, pad.y, 96, 96).setInteractive({ useHandCursor: true })
      zone.setDepth(3)
      zone.on('pointerdown', () => this.bridge.onPadTap(index))
    })

    this.ready = true
  }

  update(time: number, delta: number): void {
    if (!this.ready || !this.bridge) return
    const state = this.bridge.getState()
    this.syncTowers(state)

    if (state.waveToken !== this.lastWaveToken && state.waveToken > 0) {
      this.lastWaveToken = state.waveToken
      this.spawnWave(state.wave, state.verdict)
    }

    // ระหว่างรอเคลียร์มอนก่อนจบเกม ให้มอนเดินเร็วขึ้น (ป้อมก็ยิงเร็วตาม)
    const rush = state.awaitingClear ? 5 : 1
    this.updateMonsters(delta, rush)
    this.updateTowers(time, rush)

    if (this.monsters.length !== this.reportedCount) {
      this.reportedCount = this.monsters.length
      this.bridge.onMonstersChange(this.monsters.length)
    }
  }

  private syncTowers(state: TdSceneState): void {
    state.pads.forEach((pad, index) => {
      let existing = this.towerEntries.find((entry) => entry.index === index)
      const count = pad.count ?? 1
      // ป้อมบนจุดนี้เปลี่ยนแบบหรือจำนวน (ซ้อนป้อม) ให้สร้างใหม่
      if (existing && pad.tower && (existing.id !== pad.tower || existing.count !== count)) {
        this.removeTower(existing)
        existing = undefined
      }
      if (pad.tower && !existing) {
        const info = towerTypeInfo(pad.tower)
        const sprite = this.add.image(PADS[index].x, PADS[index].y, info.sprite)
        sprite.setDisplaySize(sprite.width * (TOWER_HEIGHT / sprite.height), TOWER_HEIGHT)
        sprite.setOrigin(0.5, 0.75)
        sprite.setDepth(6)
        const label = this.add.text(PADS[index].x + 30, PADS[index].y + 16, count > 1 ? `×${count}` : '', {
          fontSize: '24px',
          fontStyle: 'bold',
          color: '#ffffff',
          stroke: '#1f2937',
          strokeThickness: 5,
        })
        label.setOrigin(0.5)
        label.setDepth(9)
        this.towerEntries.push({ index, id: pad.tower, sprite, label, count, nextFire: 0 })
      } else if (!pad.tower && existing) {
        this.removeTower(existing)
      }
    })
  }

  private removeTower(tower: TowerEntry): void {
    tower.sprite.destroy()
    tower.label.destroy()
    this.towerEntries = this.towerEntries.filter((entry) => entry !== tower)
  }

  private spawnWave(wave: number, verdict?: TdSceneState['verdict']): void {
    const config = tdWaveConfig(wave)
    // จำนวนมอนที่หลุดตามสัดส่วนความเสียหาย เอาตัวท้ายแถว
    const leaks = verdict && verdict.damage > 0
      ? Math.min(config.count, Math.ceil((config.count * verdict.damage) / verdict.enemyPower))
      : 0
    for (let i = 0; i < config.count; i += 1) {
      const key = MONSTER_KEYS[(wave + i) % MONSTER_KEYS.length]
      const monster = this.add.image(PATH[0].x, PATH[0].y, key)
      monster.setDisplaySize(monster.width * (MONSTER_HEIGHT / monster.height), MONSTER_HEIGHT)
      monster.setOrigin(0.5, 0.85)
      monster.setDepth(5)
      monster.setData('dist', -i * 46)
      monster.setData('speed', config.speedPerSecond * MONSTER_SPEED_MULT)
      monster.setData('hp', config.hp)
      monster.setData('maxHp', config.hp)
      if (verdict) {
        const leaker = i >= config.count - leaks
        monster.setData('leaker', leaker)
        monster.setData('damage', leaker ? verdict.damage / leaks : 0)
        // ตัวที่จะหลุดเป็นมอนเกราะ ให้เห็นตั้งแต่แรกว่าป้อมยิงไม่เข้า
        if (leaker) {
          monster.setScale(monster.scaleX * ARMOR_SCALE, monster.scaleY * ARMOR_SCALE)
          const shield = this.add.text(PATH[0].x, PATH[0].y, '🛡️', { fontSize: '22px' })
          shield.setOrigin(0.5)
          shield.setDepth(9)
          monster.setData('shield', shield)
        }
      }

      const barBg = this.add.rectangle(PATH[0].x, PATH[0].y, 46, 7, 0x1f2937, 0.85)
      barBg.setDepth(7)
      const bar = this.add.rectangle(PATH[0].x, PATH[0].y, 44, 5, monster.getData('leaker') ? ARMOR_COLOR : 0x22c55e, 1)
      bar.setDepth(8)
      monster.setData('barBg', barBg)
      monster.setData('bar', bar)

      this.monsters.push(monster)
    }
  }

  private updateMonsters(delta: number, rush: number): void {
    const dt = delta / 1000
    for (const monster of [...this.monsters]) {
      const dist = (monster.getData('dist') as number) + (monster.getData('speed') as number) * dt * rush
      monster.setData('dist', dist)
      const point = pointAtDistance(Math.max(0, dist))
      monster.setPosition(point.x, point.y)

      const barBg = monster.getData('barBg') as Phaser.GameObjects.Rectangle
      const bar = monster.getData('bar') as Phaser.GameObjects.Rectangle
      const hp = monster.getData('hp') as number
      const maxHp = monster.getData('maxHp') as number
      const ratio = Math.max(0, Math.min(1, hp / maxHp))
      barBg.setPosition(point.x, point.y - 46)
      bar.setPosition(point.x - 22 * (1 - ratio), point.y - 46)
      bar.setSize(44 * ratio, 5)
      const shield = monster.getData('shield') as Phaser.GameObjects.Text | undefined
      shield?.setPosition(point.x - 34, point.y - 46)

      if (monster.getData('leaker') === false && dist >= PATH_TOTAL * DEATH_LINE) {
        this.removeMonster(monster)
        continue
      }

      if (dist >= PATH_TOTAL) {
        const damage = monster.getData('damage') as number | undefined
        this.removeMonster(monster)
        this.bridge.onLeak(damage)
      }
    }
  }

  private updateTowers(time: number, rush: number): void {
    for (const tower of this.towerEntries) {
      if (time < tower.nextFire) continue
      const target = this.findTarget(tower.sprite.x, tower.sprite.y)
      if (!target) continue
      tower.nextFire = time + FIRE_COOLDOWN / rush
      const info = towerTypeInfo(tower.id)
      const bullet = this.add.image(tower.sprite.x, tower.sprite.y - 24, info.bullet)
      bullet.setDisplaySize(bullet.width * (BULLET_HEIGHT / bullet.height), BULLET_HEIGHT)
      bullet.setDepth(8)
      const targetX = target.x
      const targetY = target.y
      this.tweens.add({
        targets: bullet,
        x: targetX,
        y: targetY,
        duration: 150 / rush,
        onComplete: () => {
          bullet.destroy()
          this.damageMonster(target, info.damage)
        },
      })
    }
  }

  /** ยิงตัวธรรมดาที่ใกล้สุดก่อน ไม่มีแล้วจึงยิงมอนเกราะ */
  private findTarget(x: number, y: number): Phaser.GameObjects.Image | null {
    let best: Phaser.GameObjects.Image | null = null
    let bestDist = Number.POSITIVE_INFINITY
    for (const monster of this.monsters) {
      const d = Phaser.Math.Distance.Between(x, y, monster.x, monster.y)
      // มอนเกราะบวกระยะสมมติเท่าระยะยิง จึงแพ้ตัวธรรมดาเสมอ
      const score = monster.getData('leaker') ? d + TOWER_RANGE : d
      if (d <= TOWER_RANGE && score < bestDist) {
        best = monster
        bestDist = score
      }
    }
    return best
  }

  private damageMonster(monster: Phaser.GameObjects.Image, damage: number): void {
    if (!this.monsters.includes(monster)) return
    // server ตัดสินแล้วว่าตัวนี้หลุด กระสุนโดนเกราะ เลือดไม่ลด
    const armored = monster.getData('leaker') === true
    const hp = (monster.getData('hp') as number) - (armored ? 0 : damage)
    monster.setData('hp', hp)
    if (hp <= 0) {
      this.removeMonster(monster)
      return
    }
    monster.setTint(armored ? 0xb8c4d6 : 0xffd0d0)
    this.time.delayedCall(90, () => monster.clearTint())
  }

  private removeMonster(monster: Phaser.GameObjects.Image): void {
    const barBg = monster.getData('barBg') as Phaser.GameObjects.Rectangle | undefined
    const bar = monster.getData('bar') as Phaser.GameObjects.Rectangle | undefined
    barBg?.destroy()
    ;(monster.getData('shield') as Phaser.GameObjects.Text | undefined)?.destroy()
    bar?.destroy()
    monster.destroy()
    this.monsters = this.monsters.filter((item) => item !== monster)
  }
}

export function createTdGame(container: HTMLElement, bridge: TdBridge): Phaser.Game {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    width: STAGE_W,
    height: STAGE_H,
    parent: container,
    transparent: true,
    scale: {
      mode: Phaser.Scale.NONE,
      width: STAGE_W,
      height: STAGE_H,
    },
    scene: [TdScene],
    audio: { noAudio: true },
  })
  ;(game as unknown as { tdBridge: TdBridge }).tdBridge = bridge
  return game
}
