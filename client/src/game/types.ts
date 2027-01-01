export interface Racer {
  id: string
  name: string
  avatar: string
  progress: number
  lane: number
  isCurrent: boolean
}

export type TowerTypeId = 'cannon' | 'crystal' | 'magic'

export interface TowerTypeInfo {
  id: TowerTypeId
  name: string
  damage: number
  sprite: string
  bullet: string
  /** ระยะยิง (จำนวนช่อง) */
  range: number
}

/** ข้อมูลที่ฉากแต่ละโหมดใช้วาด แต่ละฉากเลือกเฉพาะช่องที่ต้องการ */
export interface SceneState {
  racers: Racer[]
  chestPhase: boolean
  feedback: { correct: boolean; text: string } | null
  barrageTick: number
  currentIndex: number
  wave: number
  waveToken: number
  awaitingClear: boolean
}
