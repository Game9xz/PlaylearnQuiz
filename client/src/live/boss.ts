export interface Boss {
  hp: number
  max_hp: number
  /** มีเฉพาะตอนจบเกม */
  defeated?: boolean
}

/** การโจมตีหนึ่งครั้ง id เพิ่มขึ้นเสมอ เพื่อให้ฉากรู้ว่าอันไหนใหม่ */
export interface BossHit {
  id: number
  damage: number
}
