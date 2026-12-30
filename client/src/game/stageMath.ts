export const STAGE_W = 1280
export const STAGE_H = 720

/** ใช้มุมมองแบบ orthographic สูง 10.4 หน่วย (orthographic size 5.2) */
export const CAMERA_WORLD_HEIGHT = 10.4
export const PX_PER_UNIT = STAGE_H / CAMERA_WORLD_HEIGHT

export function worldLeft(x: number): number {
  return STAGE_W / 2 + x * PX_PER_UNIT
}

export function worldTop(y: number): number {
  return STAGE_H / 2 - y * PX_PER_UNIT
}

export function unitsToPx(units: number): number {
  return units * PX_PER_UNIT
}

/**
 * วางสไปรต์โดยให้ "กึ่งกลางแนวตั้ง" อยู่ที่ y (world) และให้ "ขอบล่าง" อยู่บนพื้น
 * คืนค่า top (px) ของกล่องสไปรต์
 */
export function spriteTopForCenter(y: number, heightUnits: number): number {
  return worldTop(y) - unitsToPx(heightUnits) / 2
}
