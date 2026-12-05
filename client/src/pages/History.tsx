import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Shell from '../components/Shell'
import Button from '../components/Button'
import { getGameHistory, type GameHistoryEntry } from '../utils/history'

export default function History() {
  const navigate = useNavigate()
  const [entries, setEntries] = useState<GameHistoryEntry[]>([])
  const refresh = useCallback(() => setEntries(getGameHistory()), [])

  useEffect(() => {
    refresh()
    const intervalId = window.setInterval(refresh, 2000)
    window.addEventListener('storage', refresh)
    return () => {
      window.clearInterval(intervalId)
      window.removeEventListener('storage', refresh)
    }
  }, [refresh])

  return (
    <Shell title="History">
      <div className="history-page">
        <h1 className="h1 assignment-title">History <span aria-hidden="true">ⓘ</span></h1>
        {entries.length === 0 ? (
          <div className="assignment-empty history-empty">
            <div className="history-empty-art" aria-hidden="true"><span>📊</span><span>🦒</span></div>
            <p>Host your first game to see a history</p>
            <Button variant="cyan" onClick={() => navigate('/banks')}>◉ Discover Sets</Button>
            <button className="assignment-help-link" onClick={() => navigate('/host')}>Learn how to host</button>
          </div>
        ) : (
          <div className="panel assignment-table-wrap">
            <div className="history-toolbar">
              <span>{entries.length} hosted {entries.length === 1 ? 'game' : 'games'}</span>
              <Button variant="secondary" size="sm" onClick={refresh}>⟳ Update</Button>
            </div>
            <table className="assignment-table">
              <thead><tr><th>Game</th><th>Mode</th><th>Players</th><th>Host</th><th>Date</th></tr></thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id}>
                    <td>🎮 {entry.title}</td>
                    <td>{entry.mode}</td>
                    <td>👥 {entry.playerCount}</td>
                    <td>{entry.hostName}</td>
                    <td>{new Date(entry.startedAt).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Shell>
  )
}
