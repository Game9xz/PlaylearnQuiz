import { useEffect, useRef, useState } from 'react'

const SHEET = '/game-art/BOSS/frost_guardian_free_192x128_SpriteSheet.png'
const COLS = 16
const ROWS = 5
const POSES = {
  idle: { row: 0, frames: 6, ms: 130 },
  walk: { row: 1, frames: 10, ms: 100 },
  attack: { row: 2, frames: 14, ms: 75 },
  hit: { row: 3, frames: 7, ms: 80 },
  death: { row: 4, frames: 16, ms: 140 },
}
type Pose = keyof typeof POSES

const WALK_IN_MS = 2000
/** รอให้กระสุนชุดสุดท้ายถึงตัวก่อนค่อยล้ม */
const DEATH_DELAY_MS = 600

interface Props {
  /** เพิ่มทุกครั้งที่กระสุนโดน */
  hurt: number
  attackOnMount?: boolean
  walkIn?: boolean
  dead?: boolean
  /** เฟรมที่หมัดหรือร่างกระแทก ใช้สั่นจอ */
  onImpact: (kind: 'attack' | 'death') => void
  onDeathEnd: () => void
}

/** บอสยักษ์น้ำแข็ง เล่นท่าจาก sprite sheet ขนาดตามความกว้างของตัวครอบ */
export default function GolemSprite({ hurt, attackOnMount, walkIn, dead, onImpact, onDeathEnd }: Props) {
  const [anim, setAnim] = useState<{ pose: Pose; frame: number }>(
    () => ({ pose: walkIn ? 'walk' : attackOnMount ? 'attack' : 'idle', frame: 0 }),
  )
  const callbacks = useRef({ onImpact, onDeathEnd })
  callbacks.current = { onImpact, onDeathEnd }

  useEffect(() => {
    const { pose, frame } = anim
    if (pose === 'attack' && frame === 6) callbacks.current.onImpact('attack')
    if (pose === 'death' && frame === 7) callbacks.current.onImpact('death')
    const { frames, ms } = POSES[pose]
    const last = frame === frames - 1
    const timer = window.setTimeout(() => {
      // ตายแล้วค้างเฟรมสุดท้าย (กองเศษ)
      if (pose === 'death' && last) callbacks.current.onDeathEnd()
      else if (!last) setAnim({ pose, frame: frame + 1 })
      else setAnim({ pose: pose === 'walk' ? 'walk' : 'idle', frame: 0 })
    }, ms)
    return () => window.clearTimeout(timer)
  }, [anim])

  useEffect(() => {
    if (!walkIn) return
    const timer = window.setTimeout(() => setAnim((a) => (a.pose === 'walk' ? { pose: 'idle', frame: 0 } : a)), WALK_IN_MS)
    return () => window.clearTimeout(timer)
  }, [walkIn])

  // กำลังสะดุ้งอยู่ให้เล่นต่อจนจบ ไม่เริ่มใหม่ ไม่งั้นตอนหลายคนตีพร้อมกันบอสจะค้างเฟรมแรก
  useEffect(() => {
    if (hurt > 0) setAnim((a) => (a.pose === 'death' || a.pose === 'hit' ? a : { pose: 'hit', frame: 0 }))
  }, [hurt])

  useEffect(() => {
    if (!dead) return
    const timer = window.setTimeout(() => setAnim({ pose: 'death', frame: 0 }), DEATH_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [dead])

  const { row } = POSES[anim.pose]
  return (
    <div
      className={walkIn ? 'golem is-walking-in' : 'golem'}
      role="img"
      aria-label="บอสยักษ์น้ำแข็ง"
      style={{
        backgroundImage: `url(${SHEET})`,
        backgroundSize: `${COLS * 100}% ${ROWS * 100}%`,
        backgroundPosition: `${(anim.frame / (COLS - 1)) * 100}% ${(row / (ROWS - 1)) * 100}%`,
      }}
    />
  )
}
