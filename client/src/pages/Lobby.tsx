import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import Shell from '../components/Shell'
import Button from '../components/Button'
import { useToast } from '../components/Toast'
import { GAME_MODES, BLOOK_SKINS } from '../data/mockData'
import { addGameHistory } from '../utils/history'
import type { GameHostSettings, GameMode, QuestionBank } from '../types'

interface LobbyState {
  code: string
  bank: Partial<QuestionBank>
  mode?: GameMode
  hostName: string
  isHost: boolean
  playerName?: string
  settings?: GameHostSettings
}

const INITIAL_PLAYERS = [
  { id: 'player-1', name: 'น้องฟ้า', avatar: '🦊' },
  { id: 'player-2', name: 'น้องต้น', avatar: '🐼' },
  { id: 'player-3', name: 'น้องมีนา', avatar: '🐸' },
]

export default function Lobby() {
  const location = useLocation()
  const navigate = useNavigate()
  const { toast } = useToast()
  const state = location.state as LobbyState | null
  const [players, setPlayers] = useState(INITIAL_PLAYERS)
  const [gamePhase, setGamePhase] = useState<'lobby' | 'playing' | 'finished'>('lobby')
  const [startedAt, setStartedAt] = useState<string>()
  const randomNames = useRef(new Map<string, string>())

  useEffect(() => {
    if (!state) navigate('/host', { replace: true })
  }, [state, navigate])

  if (!state) return null

  const chosenBlookEmoji = BLOOK_SKINS.find((skin) => skin.id === state.settings?.chosenBlook)?.emoji
  const visiblePlayers = players
  const currentParticipant = state.isHost
    ? { id: `host_${state.hostName}`, name: state.hostName, avatar: chosenBlookEmoji ?? '👑' }
    : state.playerName
      ? { id: `player_${state.playerName}`, name: state.playerName, avatar: '🙂' }
      : null
  const lobbyPlayers = currentParticipant && !visiblePlayers.some((player) => player.id === currentParticipant.id)
    ? [currentParticipant, ...visiblePlayers]
    : visiblePlayers
  const isTeamGame = state.mode === 'coop-boss-battle' || state.settings?.matchType === 'teams'
  const playerName = (player: typeof lobbyPlayers[number]) => {
    if (!state.settings?.useRandomNames || player.id === currentParticipant?.id) return player.name
    const existingName = randomNames.current.get(player.id)
    if (existingName) return existingName
    const name = `Player ${Math.floor(1000 + Math.random() * 9000)}`
    randomNames.current.set(player.id, name)
    return name
  }
  const assignedPlayers = lobbyPlayers.map((player, index) => ({
    ...player,
    name: playerName(player),
    team: isTeamGame ? (index % 2 === 0 ? 'ember' as const : 'wave' as const) : undefined,
  }))
  const modeName = GAME_MODES.find((mode) => mode.id === state.mode)?.name ?? 'Classic'
  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(state.code)
      toast(`คัดลอกรหัส ${state.code} แล้ว`)
    } catch {
      toast(`รหัสห้อง: ${state.code}`)
    }
  }

  const addPlayer = () => {
    const names = ['น้องแก้ม', 'น้องบอส', 'น้องแพรว', 'น้องพีท']
    const availableAvatars = ['🐯', '🐰', '🐻', '🐨', '🦊', '🐼', '🐉', '🦉', '🐸']
    setPlayers((current) => [...current, {
      id: `player-${Date.now()}`,
      name: names[players.length % names.length],
      avatar: availableAvatars[players.length % availableAvatars.length],
    }])
  }

  const startGame = () => {
    const now = new Date().toISOString()
    setStartedAt(now)
    navigate('/game', {
      state: {
        ...state,
        players: assignedPlayers,
        startedAt: now,
      },
    })
  }

  const finishGame = () => {
    const endedAt = new Date()
    const started = startedAt ? new Date(startedAt) : endedAt
    const questions = (state.bank.questions ?? []).map((question) => ({
      id: question.id,
      text: question.text,
      timeLimit: question.timeLimit,
      answers: question.answers,
    }))

    addGameHistory({
      title: state.bank.title ?? 'เกมใหม่',
      mode: modeName,
      code: state.code,
      playerCount: lobbyPlayers.length,
      bankId: state.bank.id,
      bankTitle: state.bank.title,
      hostName: state.hostName,
      startedAt: started.toISOString(),
      endedAt: endedAt.toISOString(),
      durationSeconds: Math.max(0, Math.round((endedAt.getTime() - started.getTime()) / 1000)),
      players: lobbyPlayers.map((player) => ({
        id: player.id,
        name: playerName(player),
        avatar: player.avatar,
        score: 0,
        correctAnswers: 0,
        totalAnswered: 0,
      })),
      questions,
      answerHistory: [],
    })
    setGamePhase('finished')
    toast('บันทึกผลเกมในประวัติแล้ว')
  }

  return (
    <Shell title="Game Lobby">
      <div style={{ maxWidth: 800, margin: '0 auto' }}>
        <div className="banner">
          <h3>{state.bank.title}</h3>
          <p>โฮสต์: {state.hostName} · {modeName}</p>
          <button type="button" className="banner-code" onClick={copyCode}>
            {state.code} 📋
          </button>
        </div>

        {gamePhase === 'finished' ? (
          <div className="panel" style={{ textAlign: 'center', marginTop: 24 }}>
            <div style={{ fontSize: 56 }}>🏁</div>
            <h2 className="h2">เกมจบแล้ว!</h2>
            <p className="muted">ประวัติการเล่นถูกบันทึกไว้แล้ว</p>
            <Button variant="cyan" onClick={() => navigate('/history')}>ดูประวัติการเล่น</Button>
          </div>
        ) : (
          <div className="panel" style={{ marginTop: 20 }}>
            <div className="row-between" style={{ marginBottom: 16 }}>
              <h2 className="h2" style={{ margin: 0 }}>👥 ผู้เล่น ({lobbyPlayers.length})</h2>
              {state.isHost && gamePhase === 'lobby' && state.settings?.allowLateJoining !== false && (
                <Button variant="light" size="sm" onClick={addPlayer}>+ เพิ่มผู้เล่น</Button>
              )}
            </div>
            {isTeamGame ? (
              <div className="coop-team-grid">
                {[
                  { id: 'ember', name: 'ทีมอัคคี', icon: '🔥' },
                  { id: 'wave', name: 'ทีมวารี', icon: '🌊' },
                ].map((team) => (
                  <section className={`coop-team-card ${team.id}`} key={team.id}>
                    <h3>{team.icon} {team.name}</h3>
                    {assignedPlayers.filter((player) => player.team === team.id).map((player) => (
                      <div key={player.id} className="coop-team-player">
                        <span className="face">{player.avatar}</span>
                        <span className="coop-team-player-name">{player.name}</span>
                        <small>{player.id === currentParticipant?.id ? 'คุณ' : 'ผู้เล่นจำลอง'}</small>
                      </div>
                    ))}
                  </section>
                ))}
              </div>
            ) : (
              <div className="players">
                {assignedPlayers.map((player) => (
                  <div key={player.id} className="player">
                    <div className="face">{player.avatar}</div>
                    <div>
                      <div className="pname">{player.name}</div>
                      <div className="pmeta">{player.id === currentParticipant?.id ? 'คุณ' : 'ออนไลน์'}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {state.isHost ? (
              <div style={{ marginTop: 24 }}>
                {gamePhase === 'lobby' ? (
                  <Button variant="green" size="lg" block onClick={startGame}>▶️ เริ่มเกม</Button>
                ) : (
                  <Button variant="cyan" size="lg" block onClick={finishGame}>🏁 จบเกมและบันทึกประวัติ</Button>
                )}
              </div>
            ) : (
              <p className="muted" style={{ textAlign: 'center', marginTop: 16 }}>⏳ กำลังรอโฮสต์เริ่มเกม...</p>
            )}
          </div>
        )}
      </div>
    </Shell>
  )
}
