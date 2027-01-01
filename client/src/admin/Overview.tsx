import Button from '../components/Button'
import { getStats, type Stats } from '../api/admin'
import { LoadState, MODE_LABELS, useLoad } from './shared'
import Icon from '../components/Icon'

const dayLabel = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })

function Tile({ label, value, note }: { label: string; value: number; note: string }) {
  return (
    <div className="admin-tile">
      <span>{label}</span>
      <strong>{value.toLocaleString('th-TH')}</strong>
      <small>{note}</small>
    </div>
  )
}

function DailyGames({ days }: { days: Stats['games_last_7_days'] }) {
  const max = Math.max(1, ...days.map((d) => d.games))
  return (
    <div className="admin-panel">
      <h2 className="h3">เกมที่เริ่มเล่น 7 วันล่าสุด</h2>
      <div className="admin-columns">
        {days.map((day) => (
          <div key={day.date} className="admin-column" title={`${dayLabel(day.date)}: ${day.games} เกม`}>
            <div className="admin-column-track">
              <span className="admin-column-value">{day.games}</span>
              <span className="admin-column-bar" style={{ height: `${(day.games / max) * 85}%` }} />
            </div>
            <small>{dayLabel(day.date)}</small>
          </div>
        ))}
      </div>
    </div>
  )
}

function ModeGames({ modes }: { modes: Stats['games_by_mode'] }) {
  const max = Math.max(1, ...modes.map((m) => m.games))
  return (
    <div className="admin-panel">
      <h2 className="h3">จำนวนเกมแยกตามโหมด (ทั้งหมด)</h2>
      {modes.length === 0 && <p className="muted">ยังไม่มีเกม</p>}
      {modes.map((mode) => (
        <div key={mode.game_mode} className="admin-row-bar">
          <span>{MODE_LABELS[mode.game_mode] ?? mode.game_mode}</span>
          <div><i style={{ width: `${(mode.games / max) * 100}%` }} /></div>
          <b>{mode.games}</b>
        </div>
      ))}
    </div>
  )
}

export default function Overview() {
  const { data, error, reload } = useLoad(getStats)

  return (
    <>
      <div className="admin-toolbar">
        <h1 className="h2">ภาพรวมระบบ</h1>
        <Button variant="light" size="sm" onClick={reload}><Icon name="refresh" /> รีเฟรช</Button>
      </div>
      <LoadState data={data} error={error} />
      {data && (
        <>
          <div className="admin-tiles">
            <Tile label="User" value={data.teachers.total} note={`ใหม่ใน 7 วัน ${data.teachers.new_last_7_days} · ถูกระงับ ${data.teachers.suspended}`} />
            <Tile label="ชุดคำถาม" value={data.question_sets.total} note={`สาธารณะ ${data.question_sets.public} · ถูกถอด ${data.question_sets.blocked}`} />
            <Tile label="ห้องเกม" value={data.rooms.total} note={`รอผู้เล่น ${data.rooms.waiting} · กำลังเล่น ${data.rooms.in_progress} · จบแล้ว ${data.rooms.finished}`} />
          </div>
          <DailyGames days={data.games_last_7_days} />
          <ModeGames modes={data.games_by_mode} />
        </>
      )}
    </>
  )
}
