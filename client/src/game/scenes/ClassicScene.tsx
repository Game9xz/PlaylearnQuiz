import type { EngineState } from '../types'
import WorldSprite from '../WorldSprite'
import { blookSprite } from '../avatars'

const CLASSIC_GROUND_Y = -3.05

/** โหมด Classic — Magic Girl + สัตว์เลี้ยง บนพื้นถนน (React + CSS) */
export default function ClassicScene({ state }: { state: Pick<EngineState, 'classicMood' | 'players' | 'currentPlayerId'> }) {
  const mood = state.classicMood
  const girlSprite = mood === 'happy'
    ? '/game-art/magicgirl-happy.png'
    : mood === 'sad'
      ? '/game-art/magicgirl-sad.png'
      : '/game-art/magicgirl-neutral.png'
  const currentAvatar = state.players.find((player) => player.id === state.currentPlayerId)?.avatar ?? ''

  return (
    <div className="scene scene-classic">
      <img className="scene-bg" src="/game-art/map-classic.png" alt="" draggable={false} />
      <WorldSprite
        src={girlSprite}
        x={0}
        y={CLASSIC_GROUND_Y + 1.65}
        heightUnits={3.3}
        className="scene-sprite"
      />
      <WorldSprite
        src={blookSprite(currentAvatar)}
        x={2.2}
        y={CLASSIC_GROUND_Y + 0.75}
        heightUnits={1.5}
        className="scene-sprite scene-bob"
      />
    </div>
  )
}
