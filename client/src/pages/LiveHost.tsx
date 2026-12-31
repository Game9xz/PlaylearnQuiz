import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import type { Socket } from 'socket.io-client'
import Shell from '../components/Shell'
import Button from '../components/Button'
import { useToast } from '../components/Toast'
import { AUTH_EXPIRED_EVENT, errorMessage, getToken } from '../api/http'
import { createSocket } from '../api/socket'
import {
  finishGame, getPlayers, getRoom, getSessionQuestions, kickPlayer, startGame,
  type LiveQuestion, type RoomInfo, type RoomPlayer, type Standing,
} from '../api/rooms'
import LiveStage, { useCountdown } from '../live/LiveStage'
import Leaderboard from '../live/Leaderboard'
import RaceTrack from '../live/RaceTrack'
import { toRacer } from '../live/race'
import { downloadGameExcel } from '../api/history'

interface Current {
  question: LiveQuestion
  durationMs: number
}

/** หน้าครู: classic เปิดคำถามทีละข้อ, racing ดูการแข่ง ทั้งสองโหมดดูอันดับและจบเกมได้ */
export default function LiveHost() {
  const { code = '' } = useParams()
  const navigate = useNavigate()
  const { toast } = useToast()
  const socketRef = useRef<Socket | null>(null)
  const [status, setStatus] = useState<RoomInfo['status'] | 'loading'>('loading')
  const [players, setPlayers] = useState<RoomPlayer[]>([])
  const [questions, setQuestions] = useState<LiveQuestion[]>([])
  const [current, setCurrent] = useState<Current | null>(null)
  const [correct, setCorrect] = useState<string>()
  const [board, setBoard] = useState<Standing[]>([])
  // null = ไม่รู้ (refresh กลางข้อ server ไม่มี API ให้ถามย้อนหลัง)
  const [answered, setAnswered] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState('')
  // racing: ระยะทางของแต่ละคน มาจาก score-updated
  const [distances, setDistances] = useState<Record<string, number>>({})
  const timeLeft = useCountdown(current?.durationMs ?? 0, current?.question.session_question_id)

  const loadQuestions = useCallback(async () => {
    const list = await getSessionQuestions(code)
    setQuestions(list)
    // refresh กลางเกม: กลับไปที่ข้อล่าสุดที่เปิดแล้ว
    const last = [...list].reverse().find((q) => q.started_at)
    if (last) {
      const remaining = Date.parse(last.started_at!) + last.time_limit * 1000 - Date.now()
      setCurrent((value) => value ?? { question: last, durationMs: Math.max(0, remaining) })
    }
    return list
  }, [code])

  useEffect(() => {
    let active = true
    const socket = createSocket(getToken())
    socketRef.current = socket
    const loadPlayers = () => getPlayers(code).then((list) => { if (active) setPlayers(list) })

    socket.on('connect', () => {
      socket.emit('host-join-room', { roomCode: code })
    })
    socket.on('connect_error', (error) => toast(`เชื่อมต่อไม่ได้: ${error.message}`))
    socket.on('host-room-joined', () => {
      getRoom(code)
        .then(async (room) => {
          if (!active) return
          setMode(room.game_mode)
          setStatus(room.status)
          await loadPlayers()
          if (room.status === 'in_progress') await loadQuestions()
        })
        .catch((error) => toast(errorMessage(error)))
    })
    socket.on('host-join-room-error', ({ message }) => toast(message))
    socket.on('player-list-updated', ({ players: list }) => setPlayers(list))
    socket.on('player-joined', () => { void loadPlayers().catch(() => {}) })
    socket.on('question-started', (question: LiveQuestion) => {
      setCorrect(undefined)
      setAnswered(0)
      setCurrent({ question, durationMs: question.time_limit * 1000 })
    })
    socket.on('score-updated', (update: { room_player_id: number | string; totalScore: number }) => {
      setAnswered((count) => (count === null ? null : count + 1))
      setDistances((all) => ({ ...all, [String(update.room_player_id)]: update.totalScore }))
    })
    socket.on('question-ended', (summary: { correct_option_key: string; leaderboard: Standing[] }) => {
      setCorrect(summary.correct_option_key)
      setBoard(summary.leaderboard)
    })
    socket.on('start-question-error', ({ message }) => toast(message))
    // admin ปิดห้อง หรือระงับบัญชี
    socket.on('room-closed', () => {
      toast('ห้องนี้ถูกปิดโดยผู้ดูแลระบบ')
      navigate('/dashboard', { replace: true })
    })
    socket.on('account-suspended', () => {
      toast('บัญชีนี้ถูกระงับ')
      window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT))
    })
    socket.on('game-finished', ({ leaderboard }) => {
      setBoard(leaderboard)
      setStatus('finished')
    })

    return () => {
      active = false
      socket.disconnect()
    }
  }, [code, toast, loadQuestions, navigate])

  const run = async (task: () => Promise<unknown>) => {
    setBusy(true)
    try {
      await task()
    } catch (error) {
      toast(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const openQuestion = (question: LiveQuestion) =>
    socketRef.current?.emit('start-question', { sessionQuestionId: Number(question.session_question_id) })

  const start = () => run(async () => {
    await startGame(code)
    setStatus('in_progress')
    const list = await loadQuestions()
    if (mode !== 'racing' && list[0]) openQuestion(list[0])
  })

  const next = current
    ? questions.find((q) => q.question_order === current.question.question_order + 1)
    : questions[0]
  const questionOpen = Boolean(current && !correct && timeLeft > 0)
  const connected = players.filter((p) => p.connection_status === 'connected')

  if (status === 'loading') {
    return <Shell title="ห้องเกม"><div className="panel">กำลังเชื่อมต่อ...</div></Shell>
  }

  if (status === 'finished') {
    return (
      <Shell title="ผลเกม">
        <div className="panel mode-results game-result">
          <h1 className="h1">จบเกมแล้ว!</h1>
          <Leaderboard rows={board} unit={mode === 'racing' ? 'เมตร' : undefined} />
          <Button variant="secondary" disabled={busy} onClick={() => run(() => downloadGameExcel(code))}>⬇ ดาวน์โหลดผล Excel</Button>
          <Button variant="cyan" onClick={() => navigate('/host')}>เปิดห้องใหม่</Button>
        </div>
      </Shell>
    )
  }

  if (status === 'waiting') {
    return (
      <Shell title="Game Lobby">
        <div style={{ maxWidth: 800, margin: '0 auto' }}>
          <div className="banner">
            <h3>ให้นักเรียนเข้า {window.location.host}/join แล้วกรอกรหัส</h3>
            <button
              type="button"
              className="banner-code"
              onClick={() => { void navigator.clipboard.writeText(code).then(() => toast(`คัดลอกรหัส ${code} แล้ว`)) }}
            >
              {code} 📋
            </button>
          </div>
          <div className="panel" style={{ marginTop: 20 }}>
            <h2 className="h2">👥 ผู้เล่น ({connected.length})</h2>
            <div className="players">
              {connected.map((player) => (
                <div key={player.room_player_id} className="player">
                  <div className="face">🙂</div>
                  <div><div className="pname">{player.player_name}</div></div>
                  <button
                    type="button"
                    aria-label={`นำ ${player.player_name} ออกจากห้อง`}
                    onClick={() => { void run(() => kickPlayer(code, player.room_player_id)) }}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
            <Button variant="green" size="lg" block disabled={busy || connected.length === 0} onClick={() => { void start() }}>
              ▶️ เริ่มเกม
            </Button>
          </div>
        </div>
      </Shell>
    )
  }

  if (mode === 'racing') {
    const total = questions.length
    const racing = players
      .map((player) => ({ ...player, total_score: distances[String(player.room_player_id)] ?? 0 }))
      .filter((player) => player.connection_status === 'connected' || player.total_score > 0)
      .sort((a, b) => b.total_score - a.total_score)
    // ระยะเท่ากันได้อันดับเดียวกันระหว่างแข่ง ตอนจบ server ตัดสินด้วยเวลา
    const rows = racing.map((player) => ({
      ...player,
      rank: racing.findIndex((other) => other.total_score === player.total_score) + 1,
    }))

    return (
      <Shell title={`ห้อง ${code}`}>
        <RaceTrack
          racers={rows.map((row) => toRacer(row.room_player_id, row.player_name, row.total_score, total))}
          chips={[`ผู้แข่ง ${connected.length} คน`, `เส้นชัย ${total} เมตร`]}
        />
        <div className="row" style={{ gap: 12, justifyContent: 'center', marginTop: 16 }}>
          <Button variant="green" size="lg" disabled={busy} onClick={() => { void run(() => finishGame(code)) }}>
            🏁 จบเกม
          </Button>
        </div>
        <div className="panel" style={{ marginTop: 16 }}><Leaderboard rows={rows} unit="เมตร" /></div>
      </Shell>
    )
  }

  return (
    <Shell title={`ห้อง ${code}`}>
      {current && (
        <LiveStage
          question={current.question}
          totalQuestions={questions.length}
          timeLeft={correct ? 0 : timeLeft}
          correct={correct}
          chips={answered === null ? [] : [`ตอบแล้ว ${answered}/${connected.length}`]}
        />
      )}
      <div className="row" style={{ gap: 12, justifyContent: 'center', marginTop: 16 }}>
        {next && (
          <Button variant="cyan" size="lg" disabled={busy || questionOpen} onClick={() => openQuestion(next)}>
            {current ? 'ข้อถัดไป →' : 'เปิดข้อแรก'}
          </Button>
        )}
        <Button variant={next ? 'light' : 'green'} size="lg" disabled={busy} onClick={() => { void run(() => finishGame(code)) }}>
          🏁 จบเกม
        </Button>
      </div>
      {board.length > 0 && <div className="panel" style={{ marginTop: 16 }}><Leaderboard rows={board} /></div>}
    </Shell>
  )
}
