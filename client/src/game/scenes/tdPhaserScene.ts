import Phaser from 'phaser'
import {
  TD_ART,
  TD_COLS,
  TD_MAP_HEIGHT_PX,
  TD_MAP_WIDTH_PX,
  TD_MAX_LEVEL,
  TD_PATH_PIXELS,
  TD_ROWS,
  TD_TOWER_TYPES,
  tdWaveConfig,
  towerSprite,
  towerTypeInfo,
} from '../towerDefense'
import { STAGE_H, STAGE_W } from '../stageMath'
import type { SceneState, TowerTypeId } from '../types'

export interface TdTower {
  tile: number
  id: TowerTypeId
  level: number
}

/** ค่าที่ฉากใช้จริง ป้อมและไฮไลต์มาจากหน้าผู้เล่น */
export interface TdSceneState extends Pick<SceneState, 'waveToken' | 'wave' | 'awaitingClear'> {
  towers: TdTower[]
  /** ช่องที่ไฮไลต์ว่าวางได้ */
  highlight: number[]
  /** ช่องที่กำลังเลือก โชว์วงระยะยิง ถ้า ghost จะโชว์ภาพป้อมจางๆ ด้วย */
  preview: (TdTower & { ghost: boolean }) | null
  /**
   * ผลที่ server ตัดสินแล้วของระลอกล่าสุด: ดาเมจที่ฐานโดน และแรงของศัตรู
   * ไม่ส่ง = ผลขึ้นกับการยิงในฉาก
   */
  verdict?: { damage: number; enemyPower: number }
}

export interface TdBridge {
  getState: () => TdSceneState
  /** damage = ส่วนของความเสียหายที่มอนตัวนี้ถือมา */
  onLeak: (damage?: number) => void
  onTileTap: (tile: number) => void
  onMonstersChange: (count: number) => void
}

const BG_KEY = `${TD_ART}/tower-defend.png`
const TOWER_KEYS = TD_TOWER_TYPES.flatMap((tower) => (
  Array.from({ length: TD_MAX_LEVEL }, (_, i) => towerSprite(tower.id, i + 1))
))
const BULLET_KEYS = TD_TOWER_TYPES.map((tower) => tower.bullet)

/**
 * sprite sheet ของมอน: เฟรมสูง 64 มี 9 แถว = ท่า (ยืน เดิน ตาย) x ทิศ (ลง ขึ้น ข้าง)
 * cols = จำนวนช่องต่อแถว, sideRight = รูปหันข้างหันไปทางขวา, noDeath = แถวตายดูเหมือนเดิน ใช้จางหายแทน
 */
const MONSTERS = [
  { width: 64, cols: 8, walk: 8, die: 7, sideRight: true },
  { width: 128, cols: 11, walk: 8, die: 11, sideRight: true },
  { width: 64, cols: 8, walk: 8, die: 8, sideRight: false, noDeath: true },
  { width: 64, cols: 13, walk: 8, die: 13, sideRight: false },
  { width: 64, cols: 10, walk: 8, die: 10, sideRight: false },
  { width: 64, cols: 13, walk: 4, die: 12, sideRight: true },
].map((monster, i) => ({ ...monster, key: `${TD_ART}/td-mon-${i}-new.png` }))
const WALK_POSE = 1
const DIE_POSE = 2
type Direction = 0 | 1 | 2
const DIRECTIONS: Direction[] = [0, 1, 2]
/** ตัวเลขดาเมจที่โชว์พร้อมกันได้มากสุด กันมือถือกระตุกตอนป้อมเยอะ */
const MAX_NUMBERS = 12
/** ท่าตายไม่เร่งตามตอนระลอกบุก (x5) ไม่งั้นมองไม่ทัน */
const DIE_SPEED = 1.4

const SX = STAGE_W / TD_MAP_WIDTH_PX
const SY = STAGE_H / TD_MAP_HEIGHT_PX
const TILE = STAGE_W / TD_COLS

const PATH = TD_PATH_PIXELS.map(([x, y]) => ({ x: x * SX, y: y * SY }))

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

/** มุมซ้ายบนของช่อง */
const tileOrigin = (tile: number) => ({ x: (tile % TD_COLS) * TILE, y: Math.floor(tile / TD_COLS) * TILE })
const tileCenter = (tile: number) => ({ x: tileOrigin(tile).x + TILE / 2, y: tileOrigin(tile).y + TILE / 2 })

/** เกมออนไลน์: มอนที่ต้องไม่รอดจะตายก่อนถึงตรงนี้ของเส้นทาง */
const DEATH_LINE = 0.9
const ARMOR_SCALE = 1.25
const ARMOR_COLOR = 0xcbd5e1
const FIRE_COOLDOWN = 620
const MONSTER_SPEED_MULT = 36
/** ภาพมอนมีขอบว่าง จึงสูงกว่าหนึ่งช่อง */
const MONSTER_HEIGHT = TILE * 1.05
const MONSTER_GAP = 68
const TOWER_SCALE = 0.95
const BULLET_SCALE = 1.4
/** เลเวลสูงยิงแรงและถี่ขึ้นให้เห็น */
const LEVEL_DAMAGE = [1, 1.8, 2.6]
const LEVEL_SPEED = [1, 1.15, 1.3]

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

interface TowerEntry extends TdTower {
  sprite: Phaser.GameObjects.Image
  label: Phaser.GameObjects.Text
  nextFire: number
}

class TdScene extends Phaser.Scene {
  private bridge!: TdBridge
  private towerEntries: TowerEntry[] = []
  private monsters: Phaser.GameObjects.Sprite[] = []
  /** มอนที่ตายแล้วแต่ยังเล่นท่าตายอยู่ */
  private dying = 0
  private numbers = 0
  private marks?: Phaser.GameObjects.Graphics
  private ghost?: Phaser.GameObjects.Image
  private marksKey = ''
  private lastWaveToken = 0
  private reportedCount = -1
  private ready = false

  constructor() {
    super('td')
  }

  init(): void {
    this.towerEntries = []
    this.monsters = []
    this.dying = 0
    this.numbers = 0
    this.ghost = undefined
    this.marksKey = ''
    this.lastWaveToken = 0
    this.reportedCount = -1
    this.ready = false
  }

  preload(): void {
    // bridge ถูกส่งผ่าน game.tdBridge (กำหนดหลังสร้าง instance) เพื่อความชัวร์ใน StrictMode
    this.bridge = (this.game as unknown as { tdBridge: TdBridge }).tdBridge
    for (const key of [BG_KEY, ...TOWER_KEYS, ...BULLET_KEYS]) this.load.image(key, key)
    for (const { key, width } of MONSTERS) this.load.spritesheet(key, key, { frameWidth: width, frameHeight: 64 })
  }

  create(): void {
    // ภาพ pixel art ขยายแบบคมๆ
    for (const key of [BG_KEY, ...TOWER_KEYS, ...BULLET_KEYS, ...MONSTERS.map((m) => m.key)]) {
      this.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST)
    }
    this.createAnimations()
    const bg = this.add.image(STAGE_W / 2, STAGE_H / 2, BG_KEY)
    bg.setDisplaySize(STAGE_W, STAGE_H)
    bg.setDepth(-10)

    this.marks = this.add.graphics()
    this.marks.setDepth(3)

    for (let tile = 0; tile < TD_COLS * TD_ROWS; tile += 1) {
      const { x, y } = tileCenter(tile)
      const zone = this.add.zone(x, y, TILE, TILE).setInteractive({ useHandCursor: false })
      zone.on('pointerdown', () => this.bridge.onTileTap(tile))
    }

    this.ready = true
  }

  update(time: number, delta: number): void {
    if (!this.ready || !this.bridge) return
    const state = this.bridge.getState()
    this.syncTowers(state)
    this.syncMarks(state)

    if (state.waveToken !== this.lastWaveToken && state.waveToken > 0) {
      this.lastWaveToken = state.waveToken
      this.spawnWave(state.wave, state.verdict)
    }

    // ระหว่างรอเคลียร์มอนก่อนจบเกม ให้มอนเดินเร็วขึ้น (ป้อมก็ยิงเร็วตาม)
    const rush = state.awaitingClear ? 5 : 1
    this.updateMonsters(delta, rush)
    this.updateTowers(time, rush)

    // นับตัวที่กำลังล้มด้วย หน้าสรุปจะได้ไม่ขึ้นก่อนท่าตายจบ
    const count = this.monsters.length + this.dying
    if (count !== this.reportedCount) {
      this.reportedCount = count
      this.bridge.onMonstersChange(count)
    }
  }

  private createAnimations(): void {
    for (const { key, cols, walk, die } of MONSTERS) {
      for (const direction of DIRECTIONS) {
        const frames = (pose: number, count: number) => {
          const start = (pose * 3 + direction) * cols
          return this.anims.generateFrameNumbers(key, { start, end: start + count - 1 })
        }
        this.anims.create({ key: `${key}-walk-${direction}`, frames: frames(WALK_POSE, walk), frameRate: 10, repeat: -1 })
        this.anims.create({ key: `${key}-die-${direction}`, frames: frames(DIE_POSE, die), frameRate: 14 })
      }
    }
  }

  private addTowerImage(tower: TdTower): Phaser.GameObjects.Image {
    const { x, y } = tileOrigin(tower.tile)
    const sprite = this.add.image(x + TILE / 2, y + TILE - 6, towerSprite(tower.id, tower.level))
    sprite.setOrigin(0.5, 1)
    sprite.setScale(TOWER_SCALE)
    // แถวล่างบังแถวบน
    sprite.setDepth(6 + tower.tile / 1000)
    return sprite
  }

  private syncTowers(state: TdSceneState): void {
    for (const entry of [...this.towerEntries]) {
      const same = state.towers.some((t) => t.tile === entry.tile && t.id === entry.id && t.level === entry.level)
      if (!same) this.removeTower(entry)
    }
    for (const tower of state.towers) {
      if (this.towerEntries.some((entry) => entry.tile === tower.tile)) continue
      const { x, y } = tileOrigin(tower.tile)
      const label = this.add.text(x + TILE / 2, y + TILE - 8, ['I', 'II', 'III'][tower.level - 1], {
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#fde68a',
        stroke: '#1f2937',
        strokeThickness: 5,
      })
      label.setOrigin(0.5)
      label.setDepth(7)
      this.towerEntries.push({ ...tower, sprite: this.addTowerImage(tower), label, nextFire: 0 })
    }
  }

  /** ช่องที่วางได้ วงระยะยิง และภาพป้อมตัวอย่าง วาดใหม่เมื่อมีอะไรเปลี่ยน */
  private syncMarks(state: TdSceneState): void {
    const preview = state.preview
    const key = JSON.stringify([state.highlight, preview])
    if (key === this.marksKey || !this.marks) return
    this.marksKey = key
    this.marks.clear()
    this.ghost?.destroy()
    this.ghost = undefined

    for (const tile of state.highlight) {
      const { x, y } = tileOrigin(tile)
      this.marks.fillStyle(0xffffff, 0.22)
      this.marks.fillRoundedRect(x + 6, y + 6, TILE - 12, TILE - 12, 10)
      this.marks.lineStyle(2, 0xffffff, 0.8)
      this.marks.strokeRoundedRect(x + 6, y + 6, TILE - 12, TILE - 12, 10)
    }

    if (!preview) return
    const center = tileCenter(preview.tile)
    const radius = towerTypeInfo(preview.id).range * TILE
    this.marks.fillStyle(0x38bdf8, 0.14)
    this.marks.fillCircle(center.x, center.y, radius)
    this.marks.lineStyle(3, 0xffffff, 0.9)
    this.marks.strokeCircle(center.x, center.y, radius)
    this.marks.lineStyle(4, 0xfacc15, 1)
    const { x, y } = tileOrigin(preview.tile)
    this.marks.strokeRoundedRect(x + 3, y + 3, TILE - 6, TILE - 6, 10)
    if (preview.ghost) this.ghost = this.addTowerImage(preview).setAlpha(0.65)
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
      const type = (wave + i) % MONSTERS.length
      const monster = this.add.sprite(PATH[0].x, PATH[0].y, MONSTERS[type].key)
      monster.setData('type', type)
      monster.setScale(MONSTER_HEIGHT / monster.height)
      monster.setDepth(5)
      monster.setData('dist', -i * MONSTER_GAP)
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
      // เลือกท่าเดินตามทิศ หันข้างอีกฝั่งใช้การกลับภาพ
      const ahead = pointAtDistance(Math.max(0, dist) + 8)
      const dx = ahead.x - point.x
      const dy = ahead.y - point.y
      if (dx !== 0 || dy !== 0) {
        const { key, sideRight } = MONSTERS[monster.getData('type') as number]
        const side = Math.abs(dx) > Math.abs(dy)
        const direction: Direction = side ? 2 : dy > 0 ? 0 : 1
        monster.setData('direction', direction)
        monster.setFlipX(side && (dx > 0) !== sideRight)
        monster.anims.play(`${key}-walk-${direction}`, true)
        monster.anims.timeScale = rush
      }

      const barBg = monster.getData('barBg') as Phaser.GameObjects.Rectangle
      const bar = monster.getData('bar') as Phaser.GameObjects.Rectangle
      const hp = monster.getData('hp') as number
      const maxHp = monster.getData('maxHp') as number
      const ratio = Math.max(0, Math.min(1, hp / maxHp))
      barBg.setPosition(point.x, point.y - 40)
      bar.setPosition(point.x - 22 * (1 - ratio), point.y - 40)
      bar.setSize(44 * ratio, 5)
      const shield = monster.getData('shield') as Phaser.GameObjects.Text | undefined
      shield?.setPosition(point.x - 34, point.y - 40)

      if (monster.getData('leaker') === false && dist >= PATH_TOTAL * DEATH_LINE) {
        this.killMonster(monster)
        continue
      }

      if (dist >= PATH_TOTAL) {
        const damage = monster.getData('damage') as number | undefined
        this.removeMonster(monster)
        this.cameras.main.shake(300, 0.008)
        this.cameras.main.flash(300, 255, 40, 40)
        this.bridge.onLeak(damage)
      }
    }
  }

  private updateTowers(time: number, rush: number): void {
    for (const tower of this.towerEntries) {
      if (time < tower.nextFire) continue
      const info = towerTypeInfo(tower.id)
      const center = tileCenter(tower.tile)
      const target = this.findTarget(center.x, center.y, info.range * TILE)
      if (!target) continue
      tower.nextFire = time + FIRE_COOLDOWN / LEVEL_SPEED[tower.level - 1] / rush
      const bullet = this.add.image(center.x, center.y - TILE * 0.6, info.bullet)
      bullet.setScale(BULLET_SCALE * (1 + (tower.level - 1) * 0.15))
      bullet.setDepth(8)
      const targetX = target.x
      const targetY = target.y
      // ภาพลูกธนูชี้ขึ้น หมุนให้หัวชี้หาเป้า
      bullet.setRotation(Math.atan2(targetY - bullet.y, targetX - bullet.x) + Math.PI / 2)
      // ป้อมยุบแล้วเด้งกลับตอนยิง
      this.tweens.add({
        targets: tower.sprite,
        scaleX: TOWER_SCALE * 1.1,
        scaleY: TOWER_SCALE * 0.9,
        duration: 70 / rush,
        yoyo: true,
      })
      this.tweens.add({
        targets: bullet,
        x: targetX,
        y: targetY,
        duration: 150 / rush,
        onComplete: () => {
          bullet.destroy()
          this.damageMonster(target, info.damage * LEVEL_DAMAGE[tower.level - 1])
        },
      })
    }
  }

  /** ยิงตัวธรรมดาที่ใกล้สุดก่อน ไม่มีแล้วจึงยิงมอนเกราะ */
  private findTarget(x: number, y: number, range: number): Phaser.GameObjects.Sprite | null {
    let best: Phaser.GameObjects.Sprite | null = null
    let bestDist = Number.POSITIVE_INFINITY
    for (const monster of this.monsters) {
      const d = Phaser.Math.Distance.Between(x, y, monster.x, monster.y)
      // มอนที่ยังอยู่นอกแมพยังยิงไม่ได้
      if (monster.x < 0) continue
      // มอนเกราะบวกระยะสมมติเท่าระยะยิง จึงแพ้ตัวธรรมดาเสมอ
      const score = monster.getData('leaker') ? d + range : d
      if (d <= range && score < bestDist) {
        best = monster
        bestDist = score
      }
    }
    return best
  }

  private damageMonster(monster: Phaser.GameObjects.Sprite, damage: number): void {
    if (!this.monsters.includes(monster)) return
    // server ตัดสินแล้วว่าตัวนี้หลุด กระสุนโดนเกราะ เลือดไม่ลด
    const armored = monster.getData('leaker') === true
    const hp = (monster.getData('hp') as number) - (armored ? 0 : damage)
    monster.setData('hp', hp)
    if (!armored) this.showDamage(monster.x, monster.y, Math.round(damage))
    if (hp <= 0) {
      this.killMonster(monster)
      return
    }
    monster.setTint(armored ? 0x8a9bb5 : 0xff7a7a)
    this.time.delayedCall(60, () => { if (monster.active) monster.clearTint() })
  }

  private showDamage(x: number, y: number, damage: number): void {
    if (this.numbers >= MAX_NUMBERS) return
    this.numbers += 1
    const text = this.add.text(x, y - 46, `${damage}`, {
      fontSize: '20px',
      fontStyle: 'bold',
      color: '#fde68a',
      stroke: '#3b1d00',
      strokeThickness: 4,
    })
    text.setOrigin(0.5)
    text.setDepth(10)
    this.tweens.add({
      targets: text,
      y: y - 80,
      alpha: 0,
      duration: 600,
      onComplete: () => {
        this.numbers -= 1
        text.destroy()
      },
    })
  }

  /** เอาออกจากเกมทันที (ป้อมไม่ยิงซ้ำ) แต่ให้ตัวเล่นท่าตายก่อนจางหาย */
  private killMonster(monster: Phaser.GameObjects.Sprite): void {
    const { key, noDeath } = MONSTERS[monster.getData('type') as number]
    const direction = (monster.getData('direction') as Direction | undefined) ?? 2
    this.detachMonster(monster)
    this.dying += 1
    monster.clearTint()
    monster.setDepth(4)
    const fade = () => this.tweens.add({
      targets: monster,
      alpha: 0,
      duration: 300,
      onComplete: () => {
        this.dying -= 1
        monster.destroy()
      },
    })
    if (noDeath) {
      monster.anims.stop()
      fade()
      return
    }
    monster.once(Phaser.Animations.Events.ANIMATION_COMPLETE, fade)
    monster.anims.play(`${key}-die-${direction}`)
    monster.anims.timeScale = DIE_SPEED
  }

  private removeMonster(monster: Phaser.GameObjects.Sprite): void {
    this.detachMonster(monster)
    monster.destroy()
  }

  /** ลบหลอดเลือดกับโล่ และเอาออกจากรายชื่อมอนที่ยังสู้อยู่ */
  private detachMonster(monster: Phaser.GameObjects.Sprite): void {
    const barBg = monster.getData('barBg') as Phaser.GameObjects.Rectangle | undefined
    const bar = monster.getData('bar') as Phaser.GameObjects.Rectangle | undefined
    barBg?.destroy()
    ;(monster.getData('shield') as Phaser.GameObjects.Text | undefined)?.destroy()
    bar?.destroy()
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
    // ปุ่มของ React ที่ลอยทับฉากต้องไม่ถูกนับเป็นการแตะช่อง
    input: { windowEvents: false },
    scene: [TdScene],
    audio: { noAudio: true },
  })
  ;(game as unknown as { tdBridge: TdBridge }).tdBridge = bridge
  return game
}
