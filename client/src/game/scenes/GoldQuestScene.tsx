import { CHEST_REWARDS } from '../engine'
import type { EngineState } from '../types'
import WorldSprite from '../WorldSprite'
import { blookSprite } from '../avatars'

const GROUND_Y = -2.4
const CHEST_X = [-3, 0, 3]

/** โหมด Gold Quest — เลือกหีบสมบัติ 1 จาก 3 ใบ (React + CSS) */
export default function GoldQuestScene({
  state,
  onPickChest,
}: {
  state: EngineState
  onPickChest: (reward: number) => void
}) {
  const currentAvatar = state.players.find((player) => player.id === state.currentPlayerId)?.avatar ?? ''
  const open = state.chestPhase

  const pick = () => {
    const reward = CHEST_REWARDS[Math.floor(Math.random() * CHEST_REWARDS.length)]
    onPickChest(reward)
  }

  return (
    <div className="scene scene-goldquest">
      <img className="scene-bg" src="/game-art/map-chest.png" alt="" draggable={false} />
      <WorldSprite src="/game-art/fox.png" x={-5} y={GROUND_Y + 1.1} heightUnits={2.2} className="scene-sprite" />
      <WorldSprite src={blookSprite(currentAvatar)} x={-6.5} y={GROUND_Y + 0.65} heightUnits={1.3} className="scene-sprite scene-bob" />
      {CHEST_X.map((x, index) => (
        <WorldSprite
          key={index}
          src="/game-art/chest.png"
          x={x}
          y={GROUND_Y + 0.95}
          heightUnits={1.9}
          className={`scene-sprite chest${open ? ' chest-open' : ''}`}
          onClick={open ? pick : undefined}
          title={open ? 'เปิดหีบสมบัติ' : undefined}
        />
      ))}
    </div>
  )
}
