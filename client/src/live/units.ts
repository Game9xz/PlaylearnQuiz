const UNITS: Record<string, string> = { racing: 'เมตร', gold_quest: 'ทอง', coop_boss: 'ดาเมจ' }

/** หน่วยคะแนนตามโหมดของ server ไม่มี = คะแนน */
export const scoreUnit = (mode: string): string | undefined => UNITS[mode]
