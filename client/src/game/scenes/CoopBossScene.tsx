import type { EngineState } from '../types'
import WorldSprite from '../WorldSprite'
import { blookSprite } from '../avatars'
import { unitsToPx, worldLeft, worldTop } from '../stageMath'

const GROUND_Y = -2.2
const HERO_HEIGHT = 2.0
const BOSS_HEIGHT = 3.2
const ALLY_GAP = 2.2
const ALLY_CENTER_X = -4.5

/** โหมด Co-op Boss Battle — ฮีโร่ร่วมทีมปราบมังกร (React + CSS) */
export default function CoopBossScene({ state }: { state: Pick<EngineState, 'allies' | 'feedback' | 'barrageTick' | 'currentIndex'> }) {
  // แสดงแค่ 2 ฮีโร่แรกของแต่ละทีม (EMBER / WAVE) เพื่อไม่ให้แน่นเกินไป
  const allies = (['ember', 'wave'] as const).flatMap((team) =>
    state.allies.filter((ally) => ally.team === team).slice(0, 2),
  )
  const span = allies.length
  const bulletCount = Math.max(0, state.barrageTick)

  return (
    <div className="scene scene-coop">
      <img className="scene-bg" src="/game-art/map-boss.png" alt="" draggable={false} />

      <WorldSprite
        src="/game-art/dragon.png"
        x={5}
        y={GROUND_Y + BOSS_HEIGHT / 2}
        heightUnits={BOSS_HEIGHT}
        flipX
        className={`scene-sprite boss${state.feedback?.correct ? ' boss-hit' : ''}`}
      />

      {allies.map((ally, index) => {
        const x = ALLY_CENTER_X + (index - (span - 1) / 2) * ALLY_GAP
        const headY = GROUND_Y + HERO_HEIGHT + 1.25
        return (
          <div key={ally.id}>
            <WorldSprite
              src={blookSprite(ally.avatar)}
              x={x}
              y={GROUND_Y + HERO_HEIGHT / 2}
              heightUnits={HERO_HEIGHT}
              className={`scene-sprite${ally.isCurrent ? ' is-current-ally' : ''}`}
            />
            <div
              className={`coop-team-label ${ally.team}`}
              style={{ left: worldLeft(x), top: worldTop(headY) }}
            >
              {ally.team === 'ember' ? 'EMBER' : 'WAVE'}
            </div>
          </div>
        )
      })}

      {bulletCount > 0 && Array.from({ length: bulletCount }).map((_, index) => {
        const startX = -6 + (index - (bulletCount - 1) / 2) * 0.5
        const y = -1.2 + ((index % 3) - 1) * 0.6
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
