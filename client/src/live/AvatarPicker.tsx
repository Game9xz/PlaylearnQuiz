import { AVATARS, avatarOf } from './avatars'

/** ตัวเลือกตัวละครในห้องรอของนักเรียน */
export default function AvatarPicker({ name, id, avatar, onPick }: {
  name: string
  id: number | string
  avatar?: string | null
  onPick: (avatar: string) => void
}) {
  const mine = avatarOf(id, avatar)
  return (
    <section className="av">
      <div className="av-mine">
        <img src={`/game-art/chibi-${mine}.png`} alt="" />
        <strong>{name}</strong>
      </div>
      <div className="av-choose">
        <h2>เลือกตัวละครของคุณ</h2>
        <div className="av-grid">
          {AVATARS.map((item) => (
            <button key={item} type="button" aria-label={item} aria-pressed={item === mine} onClick={() => onPick(item)}>
              <img src={`/game-art/chibi-${item}.png`} alt="" />
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
