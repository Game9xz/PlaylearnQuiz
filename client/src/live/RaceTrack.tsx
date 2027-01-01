import { useStageScale } from '../game/useStageScale'
import RacingScene from '../game/scenes/RacingScene'
import type { Racer } from '../game/types'
import type { ReactNode } from 'react'

/** สนามแข่งเปล่าๆ ไม่มีคำถาม (หน้าครู และผู้เล่นที่รอเริ่มหรือเข้าเส้นชัยแล้ว) */
export default function RaceTrack({ racers, chips = [] }: { racers: Racer[]; chips?: ReactNode[] }) {
  const { containerRef, scale } = useStageScale()
  return (
    <div className="game-stage" ref={containerRef}>
      <div className="game-world" style={{ transform: `scale(${scale})` }}>
        <RacingScene state={{ racers }} />
        <div className="game-hud">
          <div className="game-hud-bar">
            <span className="game-hud-mode">Racing</span>
          </div>
          <div className="game-hud-chips">
            {chips.map((chip, index) => <span key={index} className="game-chip">{chip}</span>)}
          </div>
        </div>
      </div>
    </div>
  )
}
