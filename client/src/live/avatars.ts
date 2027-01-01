/** ต้องตรงกับ server/src/games/avatars.ts */
export const AVATARS = ['fox', 'panda', 'cat', 'bunny', 'lion', 'frog', 'tiger', 'shark', 'wolf', 'unicorn', 'dragon', 'bot']

/** รูปโปรไฟล์ของบัญชี: สุ่มจากเลขผู้ใช้ จึงได้ตัวเดิมทุกครั้งและทุกเครื่อง ไม่เกี่ยวกับตัวที่เลือกในห้องเกม */
export const profileSrc = (userId: number | string) => {
  let hash = 2166136261
  for (const char of String(userId)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  return `/game-art/chibi-${AVATARS[(hash >>> 0) % AVATARS.length]}.png`
}

/** ยังไม่เลือก = ตัวที่ผูกกับเลขผู้เล่น จอครูกับจอนักเรียนจึงได้ตัวเดียวกัน */
export const avatarOf = (id: number | string, avatar?: string | null) =>
  avatar || AVATARS[(Number(id) || 0) % AVATARS.length]

export const avatarSrc = (id: number | string, avatar?: string | null) =>
  `/game-art/chibi-${avatarOf(id, avatar)}.png`

/** หาตัวละครของแถวอันดับจากรายชื่อผู้เล่น (อันดับจาก server ไม่ได้ส่งตัวละครมา) */
export const playerSrc = (players: { room_player_id: number | string; avatar?: string | null }[], id: number | string) =>
  avatarSrc(id, players.find((p) => String(p.room_player_id) === String(id))?.avatar)
