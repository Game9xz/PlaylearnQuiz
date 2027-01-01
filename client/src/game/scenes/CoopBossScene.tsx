import type { ComponentProps } from 'react'
import BossFight from '../BossFight'

/** โหมด Co-op Boss Battle — ยักษ์น้ำแข็งกลางฉาก กระสุนยิงเข้ามาจากซ้ายเมื่อทีมตอบถูก (React + CSS) */
export default function CoopBossScene(props: ComponentProps<typeof BossFight>) {
  return (
    <div className="scene scene-coop">
      <img className="scene-bg" src="/game-art/map-boss.png" alt="" draggable={false} />
      <BossFight {...props} />
    </div>
  )
}
