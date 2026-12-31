import type { ReactNode } from 'react'
import type { RoomPlayer, Standing } from '../api/rooms'

/** ชื่อไฟล์โลโก้ใน game-art/gamemode ของแต่ละโหมด */
export const LOGOS: Record<string, string> = {
  classic: 'classic', racing: 'racing', gold_quest: 'goldquest', coop_boss: 'coop-boss-battle', tower_defense: 'tower-defense',
}
const SHAPES = ['▲', '◆', '●', '■']
const COLORS = ['#e0183f', '#1668d9', '#e8890c', '#128f52', '#8b3dd9', '#0e9aa7']

/** จอครูแบบเต็มหน้า ไม่มี sidebar: โลโก้โหมดซ้าย ข้อมูลหลักกลาง ปุ่มขวา */
export default function HostScreen({ mode, center, actions, children, student = false }: {
  mode: string
  /** จอนักเรียนตอนรอเริ่มเกม จัดหัวจอบนมือถือต่างจากครู */
  student?: boolean
  center?: ReactNode
  actions?: ReactNode
  children?: ReactNode
}) {
  return (
    <main className={student ? 'host-screen is-student' : 'host-screen'}>
      <header className="hs-header">
        <div>{LOGOS[mode] && <img className="hs-logo" src={`/game-art/gamemode/${LOGOS[mode]}.png`} alt={mode} />}</div>
        <div>{center}</div>
        <div className="hs-actions">{actions}</div>
      </header>
      <div className="hs-body">{children}</div>
    </main>
  )
}

/** รายชื่อในห้องรอ ครูส่ง onKick (กดชื่อ = นำออก) นักเรียนส่ง meId เพื่อเน้นชื่อตัวเอง */
export function LobbyPlayers({ players, onKick, meId }: {
  players: RoomPlayer[]
  onKick?: (player: RoomPlayer) => void
  meId?: number | string
}) {
  if (players.length === 0) return <p className="hs-empty">รอผู้เล่นเข้าห้อง...</p>
  return (
    <>
      <div className="hs-players">
        {players.map((player) => {
          // สีผูกกับผู้เล่น ไม่เปลี่ยนตามลำดับเมื่อมีคนออก
          const id = Number(player.room_player_id) || 0
          const isMe = String(player.room_player_id) === String(meId)
          const chip = (
            <>
              <span className="hs-face" style={{ background: COLORS[id % COLORS.length] }} aria-hidden="true">{SHAPES[id % SHAPES.length]}</span>
              <span className="hs-player-name">{player.player_name}</span>
              {isMe && <em className="hs-you">คุณ</em>}
            </>
          )
          return onKick ? (
            <button
              key={player.room_player_id}
              type="button"
              className="hs-player is-kickable"
              aria-label={`นำ ${player.player_name} ออกจากห้อง`}
              onClick={() => onKick(player)}
            >
              {chip}
            </button>
          ) : (
            <div key={player.room_player_id} className={isMe ? 'hs-player is-me' : 'hs-player'}>{chip}</div>
          )
        })}
      </div>
    </>
  )
}

/** อันดับสดบนจอครูระหว่างเล่น (ตอนจบเกมใช้ FinalBoard) */
export function HostBoard({ rows, unit = 'คะแนน' }: { rows: Standing[]; unit?: string }) {
  return (
    <section className="hs-board">
      <h1 className="hs-title">ตารางอันดับ</h1>
      <ol className="hs-list">
        {rows.map((row) => (
          <li key={row.room_player_id} className={`hs-line r${row.rank}`}>
            <span className="hs-rank">{row.rank}</span>
            <span className="hs-who">{row.player_name}{row.note && <small>{row.note}</small>}</span>
            <span className="hs-score">{row.total_score} {unit}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}
