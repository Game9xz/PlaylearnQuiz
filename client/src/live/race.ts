import type { Racer } from '../game/types'

const AVATARS = ['fox', 'panda', 'bot', 'frog', 'cat', 'dragon', 'wolf', 'unicorn', 'bunny', 'tiger', 'lion', 'shark']

/** server ไม่เก็บตัวละคร จึงเลือกรถและตัวละครจาก id ให้หน้าครูกับหน้าผู้เล่นเห็นตรงกัน */
export function toRacer(
  roomPlayerId: number | string,
  name: string,
  distance: number,
  total: number,
  isCurrent = false,
): Racer {
  const id = Number(roomPlayerId)
  return {
    id: String(roomPlayerId),
    name,
    avatar: AVATARS[id % AVATARS.length],
    lane: id % 8,
    progress: (distance / Math.max(1, total)) * 100,
    isCurrent,
  }
}
