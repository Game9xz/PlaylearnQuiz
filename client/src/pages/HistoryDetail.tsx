import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import Shell from '../components/Shell'
import { confirmDanger, useToast } from '../components/Toast'
import { errorMessage } from '../api/http'
import { deleteGameHistory, downloadGameExcel, getGameReport, type GameReport } from '../api/history'
import { MODE_LABELS } from '../admin/shared'
import { avatarSrc } from '../live/avatars'
import { LOGOS } from '../live/HostScreen'
import { gameDate } from '../live/OnlineHistory'
import { scoreUnit } from '../live/units'
import Icon from '../components/Icon'
import type { ReactNode } from 'react'

const percent = (part: number, total: number) => (total ? Math.round((part * 100) / total) : 0)

/** ผลละเอียดของเกมออนไลน์หนึ่งเกม */
export default function HistoryDetail() {
  const { code = '' } = useParams()
  const { toast } = useToast()
  const navigate = useNavigate()
  const [deleting, setDeleting] = useState(false)
  const [report, setReport] = useState<GameReport>()
  const [error, setError] = useState('')
  const [downloading, setDownloading] = useState(false)

  useEffect(() => {
    let active = true
    setReport(undefined)
    setError('')
    getGameReport(code)
      .then((data) => { if (active) setReport(data) })
      .catch((problem) => { if (active) setError(errorMessage(problem)) })
    return () => { active = false }
  }, [code])

  const download = async () => {
    setDownloading(true)
    try {
      await downloadGameExcel(code)
    } catch (problem) {
      toast(errorMessage(problem), 'error')
    } finally {
      setDownloading(false)
    }
  }

  const remove = async () => {
    if (!(await confirmDanger('ลบเกมนี้ถาวร? กู้คืนไม่ได้'))) return
    setDeleting(true)
    try {
      await deleteGameHistory(code)
      navigate('/history', { replace: true })
    } catch (problem) {
      toast(errorMessage(problem), 'error')
      setDeleting(false)
    }
  }

  const correct = report?.players.reduce((sum, p) => sum + p.correct, 0) ?? 0
  const incorrect = report?.players.reduce((sum, p) => sum + p.incorrect, 0) ?? 0
  const accuracy = percent(correct, correct + incorrect)
  const stat = (label: string, value: string | number, icon?: ReactNode, color?: string) => (
    <div className={icon ? 'panel hy-stat' : 'panel hy-stat is-wide'}>
      {icon && <i style={{ background: color }} aria-hidden="true">{icon}</i>}
      <div><small>{label}</small><strong>{value}</strong></div>
    </div>
  )

  return (
    <Shell title="History">
      <div className="hy-detail">
        <Link className="hy-back" to="/history"><Icon name="arrow_back" /> กลับไป History</Link>
        {error && <div className="panel" role="alert">{error}</div>}
        {!error && !report && <div className="panel">กำลังโหลด...</div>}
        {report && (
          <>
            <div className="hy-title">
              <img src={`/game-art/gamemode/${LOGOS[report.game_mode]}.png`} alt={MODE_LABELS[report.game_mode] ?? report.game_mode} />
              <div><h1 className="h1">{report.set_title}</h1><small>รหัสห้อง {report.room_code}</small></div>
            </div>
            <div className="hy-summary">
              <div className="panel hy-donut">
                {/* ยังไม่มีใครตอบ = วงสีเทา */}
                <div style={{ background: correct + incorrect ? `conic-gradient(#2fbf6b 0 ${accuracy}%, #e0565b 0 100%)` : '#e7e9f0' }}>
                  <span>{accuracy}%<small>ตอบถูก</small></span>
                </div>
              </div>
              <div className="hy-stats">
                {stat('วันที่', gameDate(report.started_at))}
                {stat('ตอบถูก', correct, <Icon name="check" />, '#2fbf6b')}
                {stat('ตอบผิด', incorrect, <Icon name="close" />, '#e0565b')}
                {stat('ผู้เล่น', report.players.length, <Icon name="group" />, '#8e63ff')}
                {stat('คำตอบทั้งหมด', correct + incorrect, '?', '#19b5c9')}
                <button type="button" className="hy-delete" disabled={deleting} onClick={() => { void remove() }}><Icon name="delete" /> ลบ</button>
                <button type="button" className="hy-download" disabled={downloading} onClick={() => { void download() }}><Icon name="download" /> ดาวน์โหลด Excel</button>
              </div>
            </div>
            <div className="panel hy-card">
              <h2 className="h2"><Icon name="trophy" /> Leaderboard</h2>
              <table className="hy-table">
                <thead>
                  <tr><th>อันดับ</th><th>นักเรียน</th><th>ความแม่นยำ</th><th>{scoreUnit(report.game_mode) ?? 'คะแนน'}</th></tr>
                </thead>
                <tbody>
                  {report.players.map((player) => {
                    const rate = percent(player.correct, player.correct + player.incorrect)
                    return (
                      <tr key={player.room_player_id}>
                        <td>{player.final_rank ?? '-'}</td>
                        <td><span className="hy-who"><img src={avatarSrc(player.room_player_id, player.avatar)} alt="" />{player.player_name}</span></td>
                        <td>
                          <div className="hy-acc">
                            <b>{rate}%</b>
                            <div className="hy-bar">
                              {player.correct > 0 && <span className="is-ok" style={{ width: `${rate}%` }}><Icon name="check" /> {player.correct}</span>}
                              {player.incorrect > 0 && <span className="is-no" style={{ width: `${100 - rate}%` }}><Icon name="close" /> {player.incorrect}</span>}
                            </div>
                          </div>
                        </td>
                        <td>{player.total_score}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </Shell>
  )
}
