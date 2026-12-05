import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import Shell from '../components/Shell'
import Button from '../components/Button'
import { useToast } from '../components/Toast'
import { addGameHistory } from '../utils/history'
import type { GameMode, QuestionBank } from '../types'

interface LobbyState {
  code: string
  bank: Partial<QuestionBank>
  mode?: GameMode
  hostName: string
  isHost: boolean
  playerName?: string
}

const BOT_PLAYERS = ['🦊 นายเอก', '🐼 นางยิ่ง', '🦁 เดชา', '🐰 มินนี่']

export default function Lobby() {
  const location = useLocation()
  const navigate = useNavigate()
  const { toast } = useToast()

  const state = location.state as LobbyState | null
  if (!state) {
    navigate('/host', { replace: true })
    return null
  }

  const [players, setPlayers] = useState<string[]>(
    state.isHost ? [state.hostName] : [state.hostName, state.playerName ?? 'คุณ'],
  )
  const [gameStarted, setGameStarted] = useState(false)

  const addBot = () => {
    const available = BOT_PLAYERS.filter((p) => !players.includes(p))
    if (available.length === 0) {
      toast('เต็มแล้ว!')
      return
    }
    setPlayers((p) => [...p, available[0]])
  }

  const start = () => {
    if (gameStarted) return
    if (players.length < 1) {
      toast('ต้องมีผู้เล่นอย่างน้อย 1 คน')
      return
    }
    addGameHistory({
      title: state.bank.title ?? 'Untitled game',
      mode: state.mode ?? 'classic',
      hostName: state.hostName,
      playerCount: players.length,
      startedAt: Date.now(),
    })
    setGameStarted(true)
    toast('🎮 เริ่มเกม!')
  }

  const copyCode = () => {
    navigator.clipboard?.writeText(state.code).catch(() => {})
    toast(`คัดลอกรหัส ${state.code} แล้ว`)
  }

  return (
    <Shell title="Game Lobby">
      <div style={{ maxWidth: 800, margin: '0 auto' }}>
        <div className="banner">
          <h3>{state.bank.title}</h3>
          <p>โฮสต์: {state.hostName}{state.mode ? ` · โหมด ${state.mode}` : ''}</p>
          <span className="banner-code" onClick={copyCode}>
            {state.code} 📋
          </span>
          <p style={{ fontSize: 13, opacity: 0.9, margin: '8px 0 0' }}>แชร์รหัสนี้ให้เพื่อนเข้ามาเล่นด้วย</p>
        </div>

        <div className="row-between" style={{ marginBottom: 16 }}>
          <h2 className="h2" style={{ margin: 0 }}>👥 ผู้เล่น ({players.length})</h2>
          {state.isHost && (
            <Button variant="secondary" size="sm" onClick={addBot}>+ เพิ่มผู้เล่น</Button>
          )}
        </div>

        <div className="players">
          {players.map((p, i) => (
            <div key={i} className="player">
              <div className="face">{i === 0 ? '👑' : '🙂'}</div>
              <div>
                <div className="pname">{p}</div>
                <div className="pmeta">{i === 0 ? 'Host' : 'Player'}</div>
              </div>
            </div>
          ))}
        </div>

        {state.isHost ? (
          <div style={{ marginTop: 24 }}>
            <Button variant="green" size="lg" block onClick={start} disabled={gameStarted}>
              {gameStarted ? '✅ บันทึกใน History แล้ว' : '▶️ เริ่มเกม'}
            </Button>
          </div>
        ) : (
          <div className="panel" style={{ textAlign: 'center', marginTop: 24 }}>
            <p className="muted">⏳ กำลังรอโฮสต์เริ่มเกม...</p>
          </div>
        )}
      </div>
    </Shell>
  )
}
