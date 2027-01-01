import type { SceneState } from '../types'
import WorldSprite from '../WorldSprite'
import { unitsToPx, worldLeft, worldTop } from '../stageMath'

const GROUND_Y = -2.2
const BOSS_HEIGHT = 5

/** โหมด Co-op Boss Battle — มังกรกลางฉาก กระสุนยิงเข้ามาจากซ้ายเมื่อทีมตอบถูก (React + CSS) */
export default function CoopBossScene({ state }: { state: Pick<SceneState, 'feedback' | 'barrageTick' | 'currentIndex'> }) {
  const bulletCount = Math.max(0, state.barrageTick)

  return (
    <div className="scene scene-coop">
      <img className="scene-bg" src="/game-art/map-boss.png" alt="" draggable={false} />

      <WorldSprite
        src="/game-art/dragon.png"
        x={0}
        y={GROUND_Y + BOSS_HEIGHT / 2}
        heightUnits={BOSS_HEIGHT}
        flipX
        className={`scene-sprite boss${state.feedback?.correct ? ' boss-hit' : ''}`}
      />

      {bulletCount > 0 && Array.from({ length: bulletCount }).map((_, index) => {
        // ระยะบินของกระสุนประมาณ 9 หน่วย เริ่มที่ -9 จึงจบที่ตัวบอส
        const startX = -9 + (index - (bulletCount - 1) / 2) * 0.5
        const y = GROUND_Y + BOSS_HEIGHT / 2 + ((index % 3) - 1) * 0.6
        return (
          <div
            key={`${state.currentIndex}-${state.barrageTick}-${index}`}
            style={{
              position: 'absolute',
              left: worldLeft(startX),
              top: worldTop(y),
              transform: 'translate(-50%, -50%)',
            }}
          >
            <img
              className="coop-bullet"
              src={`/game-art/coop-bullet-${index % 6}.png`}
              alt=""
              draggable={false}
              style={{ height: unitsToPx(0.5), width: 'auto', display: 'block' }}
            />
          </div>
        )
      })}
    </div>
  )
}
