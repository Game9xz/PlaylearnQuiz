import type { CSSProperties } from 'react'
import { unitsToPx, worldLeft, worldTop } from './stageMath'

interface WorldSpriteProps {
  src: string
  /** ตำแหน่งกึ่งกลางแนวนอน (world unit) */
  x: number
  /** ตำแหน่งกึ่งกลางแนวตั้ง (world unit) */
  y: number
  /** ความสูงของสไปรต์ (world unit) */
  heightUnits: number
  flipX?: boolean
  className?: string
  style?: CSSProperties
  /** แสดงผลเป็นวงกลมคลิกได้สำหรับหีบสมบัติ ฯลฯ */
  onClick?: () => void
  title?: string
}

/** สไปรต์ที่วางในสนามพิกัด world (1280x720) และสเกลตามกล้อง */
export default function WorldSprite({
  src,
  x,
  y,
  heightUnits,
  flipX,
  className,
  style,
  onClick,
  title,
}: WorldSpriteProps) {
  return (
    <img
      className={className}
      src={src}
      alt=""
      title={title}
      draggable={false}
      onClick={onClick}
      style={{
        position: 'absolute',
        left: worldLeft(x),
        top: worldTop(y),
        height: unitsToPx(heightUnits),
        width: 'auto',
        transform: `translate(-50%, -50%)${flipX ? ' scaleX(-1)' : ''}`,
        pointerEvents: onClick ? 'auto' : 'none',
        cursor: onClick ? 'pointer' : undefined,
        userSelect: 'none',
        ...style,
      }}
    />
  )
}
