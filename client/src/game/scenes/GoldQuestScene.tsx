import { useEffect } from 'react'
import type { SceneState } from '../types'
import WorldSprite from '../WorldSprite'
import { blookSprite } from '../avatars'
import { worldLeft, worldTop } from '../stageMath'

const GROUND_Y = -2.4
const CHEST_X = [-3, 0, 3]
/** จำนวน px บนเวทีต่อ 1 px ของรูปหีบ */
const CHEST_SCALE = 0.24

export type ChestReward = 'gold' | 'steal' | 'nothing'

/** แต่ละรูปมีพื้นที่ว่างรอบหีบไม่เท่ากัน จึงยึดด้วยกึ่งกลางหีบและขอบล่างของเงา (px ของรูป) กันหีบกระโดดตอนเปิด */
const art = (file: number, width: number, height: number, centerX: number, bottom: number) => ({
  src: `/game-art/gold-quest/${file}.png`,
  width,
  anchorX: `${(centerX / width) * 100}%`,
  anchorY: `${(bottom / height) * 100}%`,
  drawWidth: width * CHEST_SCALE,
})

const CHEST_ART = {
  closed: art(1, 699, 611, 337.5, 583),
  gold: art(2, 896, 746, 449, 700),
  steal: art(3, 800, 760, 394.5, 729),
  nothing: art(4, 811, 783, 400, 752),
}

/** โหมด Gold Quest — เลือกหีบสมบัติ 1 จาก 3 ใบ (React + CSS) */
export default function GoldQuestScene({
  state,
  opened,
  onPickChest,
}: {
  state: Pick<SceneState, 'players' | 'currentPlayerId' | 'chestPhase'>
  /** หีบที่เปิดแล้วและรางวัลข้างใน ใบอื่นยังปิดอยู่ */
  opened?: { chest: number; reward: ChestReward }
  /** หีบที่เลือก 1-3 ส่วนรางวัลตัดสินข้างนอก (server) */
  onPickChest: (chest: number) => void
}) {
  const currentAvatar = state.players.find((player) => player.id === state.currentPlayerId)?.avatar ?? ''
  const open = state.chestPhase

  // โหลดรูปไว้ก่อน หีบจะได้เปลี่ยนรูปทันทีที่ server ตอบ
  useEffect(() => {
    Object.values(CHEST_ART).forEach(({ src }) => {
      new Image().src = src
    })
  }, [])

  return (
    <div className={`scene scene-goldquest${opened ? ' has-opened' : ''}`}>
      <img className="scene-bg" src="/game-art/map-chest.png" alt="" draggable={false} />
      <WorldSprite src="/game-art/fox.png" x={-5} y={GROUND_Y + 1.1} heightUnits={2.2} className="scene-sprite" />
      <WorldSprite src={blookSprite(currentAvatar)} x={-6.5} y={GROUND_Y + 0.65} heightUnits={1.3} className="scene-sprite scene-bob" />
      {CHEST_X.map((x, index) => {
        const chest = CHEST_ART[opened?.chest === index + 1 ? opened.reward : 'closed']
        return (
          <img
            key={index}
            src={chest.src}
            alt=""
            draggable={false}
            title={open ? 'เปิดหีบสมบัติ' : undefined}
            onClick={open ? () => onPickChest(index + 1) : undefined}
            className={`scene-sprite chest${open ? ' chest-open' : ''}`}
            style={{
              position: 'absolute',
              left: worldLeft(x),
              top: worldTop(GROUND_Y),
              width: chest.drawWidth,
              transform: `translate(-${chest.anchorX}, -${chest.anchorY})`,
              transformOrigin: `${chest.anchorX} ${chest.anchorY}`,
              pointerEvents: open ? 'auto' : 'none',
              userSelect: 'none',
            }}
          />
        )
      })}
    </div>
  )
}
