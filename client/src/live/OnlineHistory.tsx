/** เกมหลายเครื่องที่จบแล้ว ดึงจาก server กดที่แถวเพื่อดูรายละเอียด */
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { errorMessage } from '../api/http'
import { getServerHistory, type ServerGame } from '../api/history'
import { MODE_LABELS } from '../admin/shared'
import { LOGOS } from './HostScreen'
import Icon from '../components/Icon'

export const gameDate = (value: string) => new Date(value).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })

export default function OnlineHistory() {
  const navigate = useNavigate()
  const [games, setGames] = useState<ServerGame[]>()
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    getServerHistory()
      .then((list) => { if (active) setGames(list) })
      .catch((problem) => { if (active) setError(errorMessage(problem)) })
    return () => { active = false }
  }, [])

  return (
    <div className="panel hy-card">
      <div className="assignment-toolbar">
        <span>เกมออนไลน์ (10 เกมล่าสุด)</span>
      </div>
      {error && <p className="muted" role="alert">{error}</p>}
      {!error && !games && <p className="muted">กำลังโหลด...</p>}
      {games?.length === 0 && <p className="muted">ยังไม่มีเกมออนไลน์ที่เล่นจบ</p>}
      {games && games.length > 0 && (
        <table className="hy-table hy-games">
          <thead>
            <tr><th>โหมด</th><th>ชุดคำถาม</th><th>ผู้เล่น</th><th>วันที่</th><th></th></tr>
          </thead>
          <tbody>
            {games.map((game) => (
              <tr key={game.room_code} onClick={() => navigate(`/history/${game.room_code}`)}>
                <td><img src={`/game-art/gamemode/${LOGOS[game.game_mode]}.png`} alt={MODE_LABELS[game.game_mode] ?? game.game_mode} /></td>
                <td>{game.set_title}</td>
                <td><Icon name="group" /> {game.total_players}</td>
                <td><span className="hy-date">{gameDate(game.started_at)}</span></td>
                <td className="hy-go"><Link to={`/history/${game.room_code}`} onClick={(event) => event.stopPropagation()}>ดูรายละเอียด <Icon name="chevron_right" /></Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
