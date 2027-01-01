import type { ReactNode } from 'react'

/** ฉากเกมบนมือถือแนวตั้ง: ภาพพื้นหลังเต็มกรอบ ตัวหนังสือและปุ่มขนาดจริง ไม่ย่อตามเวที 1280 */
export default function PhoneStage({ background, position = 'center bottom', mode, status, message, children }: {
  background: string
  /** object-position ของพื้นหลัง */
  position?: string
  mode: string
  status?: ReactNode
  /** การ์ดข้อความด้านบน */
  message?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="pstage">
      <img className="pstage-bg" src={background} alt="" style={{ objectPosition: position }} />
      <div className="pstage-top">
        <span className="pstage-pill">{mode}</span>
        {status && <span className="pstage-pill">{status}</span>}
      </div>
      {message && <div className="pstage-card">{message}</div>}
      {children}
    </div>
  )
}
