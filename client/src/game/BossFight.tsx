import { useEffect, useRef, useState } from 'react'
import GolemSprite from './GolemSprite'
import type { BossHit } from '../live/boss'

/** ต้องตรงกับเวลาของ coopBulletFly ใน global.css */
const FLY_MS = 550
const NUMBER_MS = 800
/** โชว์คำว่าปราบบอสสำเร็จก่อนไปหน้าสรุป */
const BANNER_MS = 2000

interface Props {
  /** การโจมตีเรียงตามเวลา id เพิ่มขึ้นเสมอ รายการใหม่จะยิงกระสุนชุดใหม่ */
  hits: BossHit[]
  attackOnMount?: boolean
  walkIn?: boolean
  defeated?: boolean
  /** เล่นท่าตายและโชว์ข้อความจบแล้ว */
  onDead?: () => void
}

interface Volley { id: number; x: number; y: number }
interface DamageNumber { id: number; damage: number; x: number; y: number }

/** บอส กระสุน และตัวเลขดาเมจ วางทับฉากพื้นหลัง (ใช้ทั้งจอคอมและมือถือ) */
export default function BossFight({ hits, attackOnMount, walkIn, defeated, onDead }: Props) {
  const [volleys, setVolleys] = useState<Volley[]>([])
  const [numbers, setNumbers] = useState<DamageNumber[]>([])
  const [hurt, setHurt] = useState(0)
  const [banner, setBanner] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const flash = useRef<HTMLDivElement>(null)
  const lastId = useRef(0)
  const timers = useRef<number[]>([])
  const later = (ms: number, step: () => void) => timers.current.push(window.setTimeout(step, ms))

  useEffect(() => () => {
    timers.current.forEach(window.clearTimeout)
    timers.current = []
    lastId.current = 0
    setVolleys([])
    setNumbers([])
  }, [])

  // แต่ละการตีมีกระสุนของตัวเอง ชุดใหม่ไม่ลบชุดที่ยังบินอยู่
  useEffect(() => {
    for (const { id, damage } of hits) {
      if (id <= lastId.current) continue
      lastId.current = id
      const volley = { id, x: Math.random() * 6, y: Math.random() * 14 - 7 }
      setVolleys((all) => [...all.slice(-11), volley])
      later(FLY_MS, () => {
        setVolleys((all) => all.filter((item) => item.id !== id))
        setHurt((count) => count + 1)
        setNumbers((all) => [...all.slice(-11), { id, damage, x: 38 + Math.random() * 22, y: 22 + Math.random() * 18 }])
        later(NUMBER_MS, () => setNumbers((all) => all.filter((item) => item.id !== id)))
      })
    }
  }, [hits])

  const impact = (kind: 'attack' | 'death') => {
    root.current?.animate(
      [0, -14, 12, -8, 6, 0].map((x) => ({ translate: `${x}px 0` })),
      { duration: 450 },
    )
    if (kind === 'death') flash.current?.animate([{ opacity: 0 }, { opacity: .85, offset: .15 }, { opacity: 0 }], { duration: 600 })
  }

  const deathEnd = () => {
    setBanner(true)
    if (onDead) later(BANNER_MS, onDead)
  }

  return (
    <div className="boss-fight" ref={root}>
      <GolemSprite
        hurt={hurt}
        attackOnMount={attackOnMount}
        walkIn={walkIn}
        dead={defeated}
        onImpact={impact}
        onDeathEnd={deathEnd}
      />
      {volleys.map((volley) => [0, 1, 2].map((i) => (
        <img
          key={`${volley.id}-${i}`}
          className="coop-bullet"
          src={`/game-art/coop-bullet-${(volley.id + i) % 6}.png`}
          alt=""
          draggable={false}
          style={{ marginLeft: `${volley.x + i * 2}%`, top: `${52 + volley.y + (i - 1) * 7}%` }}
        />
      )))}
      {numbers.map((n) => (
        <b key={n.id} className="coop-dmg" style={{ left: `${n.x}%`, top: `${n.y}%` }}>-{n.damage}</b>
      ))}
      {banner && <div className="boss-win"><b>ปราบบอสสำเร็จ!</b></div>}
      <div className="boss-flash" ref={flash} />
    </div>
  )
}
