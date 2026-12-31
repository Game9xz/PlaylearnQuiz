/** เกมหลายเครื่องที่จบแล้ว ดึงจาก server พร้อมปุ่มดาวน์โหลด Excel */
import { useEffect, useState } from 'react'
import Button from '../components/Button'
import { useToast } from '../components/Toast'
import { errorMessage } from '../api/http'
import { downloadGameExcel, getServerHistory, type ServerGame } from '../api/history'
import { MODE_LABELS } from '../admin/shared'

function duration(game: ServerGame) {
  if (!game.ended_at) return '-'
  const seconds = Math.max(0, Math.round((Date.parse(game.ended_at) - Date.parse(game.started_at)) / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export default function OnlineHistory() {
  const { toast } = useToast()
  const [games, setGames] = useState<ServerGame[]>()
  const [error, setError] = useState('')
  const [downloading, setDownloading] = useState('')

  useEffect(() => {
    let active = true
    getServerHistory()
      .then((list) => { if (active) setGames(list) })
      .catch((problem) => { if (active) setError(errorMessage(problem)) })
    return () => { active = false }
  }, [])

  const download = async (code: string) => {
    setDownloading(code)
    try {
      await downloadGameExcel(code)
    } catch (problem) {
      toast(errorMessage(problem), 'error')
    } finally {
      setDownloading('')
    }
  }

  return (
    <div className="panel assignment-table-wrap history-table-wrap" style={{ marginBottom: 20 }}>
      <div className="assignment-toolbar">
        <span>เกมออนไลน์ (10 เกมล่าสุด)</span>
      </div>
      {error && <p className="muted" role="alert">{error}</p>}
      {!error && !games && <p className="muted">กำลังโหลด...</p>}
      {games?.length === 0 && <p className="muted">ยังไม่มีเกมออนไลน์ที่เล่นจบ</p>}
      {games && games.length > 0 && (
        <table className="assignment-table history-table">
          <thead>
            <tr>
              <th>ชุดคำถาม</th>
              <th>โหมด</th>
              <th>รหัสห้อง</th>
              <th>ผู้เล่น</th>
              <th>เวลาเล่น</th>
              <th>วันที่จบเกม</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {games.map((game) => (
              <tr key={game.room_code}>
                <td>🎮 {game.set_title}</td>
                <td>{MODE_LABELS[game.game_mode] ?? game.game_mode}</td>
                <td>{game.room_code}</td>
                <td>👥 {game.total_players}</td>
                <td>{duration(game)}</td>
                <td>{new Date(game.ended_at ?? game.started_at).toLocaleString('th-TH')}</td>
                <td>
                  <Button size="sm" variant="secondary" disabled={downloading === game.room_code} onClick={() => download(game.room_code)}>⬇ Excel</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
