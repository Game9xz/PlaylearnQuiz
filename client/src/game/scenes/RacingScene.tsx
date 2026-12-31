import type { EngineState, Racer } from '../types'
import WorldSprite from '../WorldSprite'
import { blookSprite } from '../avatars'
import { worldLeft } from '../stageMath'

const START_X = -6.4
// จัดให้ตรงกับประตูเส้นชัย (ธงตาหมากรุก) ในภาพพื้นหลัง map-racing.png
const FINISH_X = 7.15
const ROAD_Y = -2.85
const LANE_GAP = 0.64
const CAR_HEIGHT = 1.4

/** แสดงแค่ 5 คันที่อันดับดีสุด (progress มากสุด) บนสนาม */
function selectVisibleRacers(racers: Racer[]): Racer[] {
  return [...racers].sort((a, b) => b.progress - a.progress).slice(0, 5)
}

/** โหมด Racing — แข่งรถ 8 สี บนถนน (React + CSS) */
export default function RacingScene({ state }: { state: Pick<EngineState, 'racers'> }) {
  const visible = selectVisibleRacers(state.racers)
  const count = visible.length

  return (
    <div className="scene scene-racing">
      <img className="scene-bg" src="/game-art/map-racing.png" alt="" draggable={false} />
      <div className="race-finish" style={{ left: worldLeft(FINISH_X) }} />
      {visible.map((racer, index) => {
        const progress = Math.max(0, Math.min(100, racer.progress))
        const x = START_X + (FINISH_X - START_X) * (progress / 100)
        const y = ROAD_Y + (index - (count - 1) / 2) * LANE_GAP
        const carSprite = `/game-art/race-car-${(racer.lane % 8)}.png`
        // เลนล่างสุด (index 0) อยู่หน้าเลนบน เพื่อให้เห็นสัตว์เลี้ยงครบทุกคัน
        const layer = (count - index) * 2
        return (
          <div key={racer.id} className={`race-entry${racer.isCurrent ? ' is-current' : ''}`}>
            <WorldSprite
              src={carSprite}
              x={x}
              y={y}
              heightUnits={CAR_HEIGHT}
              className="scene-sprite"
              style={{ zIndex: layer }}
            />
            <WorldSprite
              src={blookSprite(racer.avatar)}
              x={x}
              y={y + 0.7}
              heightUnits={0.75}
              className="scene-sprite"
              style={{ zIndex: layer + 1 }}
            />
          </div>
        )
      })}
    </div>
  )
}
