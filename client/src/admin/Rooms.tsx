import { useCallback, useState } from 'react'
import Button from '../components/Button'
import { useToast } from '../components/Toast'
import { closeRoom, listRooms, type AdminRoom, type RoomStatus } from '../api/admin'
import {
  ConfirmDialog, formatDate, LoadState, MODE_LABELS, PAGE_SIZE, Pager, useLoad, useSearchPage, type PendingAction,
} from './shared'

const STATUS_LABELS: Record<RoomStatus, string> = {
  waiting: 'รอผู้เล่น',
  in_progress: 'กำลังเล่น',
  finished: 'จบแล้ว',
}

export default function Rooms() {
  const { toast } = useToast()
  const { input, setInput, search, page, setPage } = useSearchPage()
  const [status, setStatus] = useState<RoomStatus | 'all'>('all')
  const load = useCallback(() => listRooms({ search, status, page, limit: PAGE_SIZE }), [search, status, page])
  const { data, error, reload } = useLoad(load)
  const [action, setAction] = useState<PendingAction>()

  const askClose = (room: AdminRoom) => {
    setAction({
      title: `ปิดห้อง ${room.room_code}`,
      detail: room.status === 'in_progress'
        ? 'เกมจะจบทันที ผู้เล่นจะเห็นผลคะแนน'
        : 'ห้องจะถูกปิดและผู้เล่นเข้าร่วมไม่ได้อีก',
      confirmLabel: 'ปิดห้อง',
      danger: true,
      run: async (reason) => {
        await closeRoom(room.room_code, reason)
        toast('ปิดห้องแล้ว')
        reload()
      },
    })
  }

  return (
    <>
      <div className="admin-toolbar">
        <h1 className="h2">ห้องเกม</h1>
        <select aria-label="กรองสถานะห้อง" value={status} onChange={(e) => { setStatus(e.target.value as RoomStatus | 'all'); setPage(1) }}>
          <option value="all">ทุกสถานะ</option>
          {Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <input type="search" aria-label="ค้นหาห้อง" placeholder="ค้นหารหัสห้องหรือชื่อครู" value={input} maxLength={100} onChange={(e) => setInput(e.target.value)} />
        <Button variant="light" size="sm" onClick={reload}>↻ รีเฟรช</Button>
      </div>
      <LoadState data={data} error={error} />
      {data && (
        <div className="admin-panel">
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>รหัส</th><th>โหมด</th><th>ครู</th><th>ผู้เล่น (ออนไลน์)</th><th>สร้างเมื่อ</th><th>สถานะ</th><th /></tr></thead>
              <tbody>
                {data.rooms.map((room) => (
                  <tr key={room.room_id}>
                    <td><code>{room.room_code}</code></td>
                    <td>{MODE_LABELS[room.game_mode] ?? room.game_mode}</td>
                    <td>{room.host_name}</td>
                    <td>{room.player_count} ({room.connected_count})</td>
                    <td>{formatDate(room.created_at)}</td>
                    <td><span className={`admin-badge ${room.status === 'finished' ? '' : 'good'}`}>{STATUS_LABELS[room.status]}</span></td>
                    <td className="admin-actions">
                      {room.status !== 'finished' && <Button variant="danger" size="sm" onClick={() => askClose(room)}>ปิดห้อง</Button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.rooms.length === 0 && <p className="muted">ไม่พบห้อง</p>}
          <Pager page={page} total={data.total} onChange={setPage} />
        </div>
      )}
      {action && <ConfirmDialog action={action} onClose={() => setAction(undefined)} />}
    </>
  )
}
