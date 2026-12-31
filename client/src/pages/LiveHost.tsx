import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import type { Socket } from 'socket.io-client'
import Shell from '../components/Shell'
import Button from '../components/Button'
import { useToast } from '../components/Toast'
import { AUTH_EXPIRED_EVENT, errorMessage, getToken } from '../api/http'
import { createSocket } from '../api/socket'
import {
  finishGame, getLiveStandings, getPlayers, getRoom, getSessionQuestions, kickPlayer, startGame,
  type LiveQuestion, type RoomInfo, type RoomPlayer, type Standing,
} from '../api/rooms'
import LiveStage, { useCountdown } from '../live/LiveStage'
import Leaderboard from '../live/Leaderboard'
import RaceTrack from '../live/RaceTrack'
import { toRacer } from '../live/race'
import { downloadGameExcel } from '../api/history'
import { scoreUnit, towerNote } from '../live/units'
import { formatClock } from '../live/clock'
import CoopBossScene from '../game/scenes/CoopBossScene'
import { useStageScale } from '../game/useStageScale'
import BossBar from '../live/BossBar'
import BossOutcome from '../live/BossOutcome'
import { bossSceneState, toAlly, type Boss } from '../live/boss'

interface Current {
  question: LiveQuestion
  durationMs: number
}

/** หน้าครู: classic เปิดคำถามทีละข้อ โหมดอื่นผู้เล่นเดินเกมเอง ครูดูความคืบหน้า ทุกโหมดดูอันดับและจบเกมได้ */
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
  // classic: ข้อปัจจุบันปิดแล้ว
  const [ended, setEnded] = useState(false)
  const [autoSeconds, setAutoSeconds] = useState<number | null>(null)
  /** นับถอยหลังไปข้อถัดไป (null = ไม่ได้นับ) */
  const [nextIn, setNextIn] = useState<number | null>(null)
  const [paused, setPaused] = useState(false)
  const [board, setBoard] = useState<Standing[]>([])
  // null = ไม่รู้ (refresh กลางข้อ server ไม่มี API ให้ถามย้อนหลัง)
  const [answered, setAnswered] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState('')
  // racing และ gold quest: ระยะทางหรือทองของแต่ละคน มาจาก score-updated
  const [scores, setScores] = useState<Record<string, number>>({})
  // tower defense: ระลอกที่แต่ละคนผ่านแล้ว และเลือดฐาน
  const [waves, setWaves] = useState<Record<string, number>>({})
  const [hps, setHps] = useState<Record<string, number>>({})
  // gold quest, coop boss และ tower defense: เวลาเกมที่เหลือ
  const [clock, setClock] = useState<{ ms: number } | null>(null)
  const gameLeft = useCountdown(clock?.ms ?? 0, clock)
  const [boss, setBoss] = useState<Boss>()
  const [hit, setHit] = useState<{ shot: number; damage: number } | null>(null)
  const timeLeft = useCountdown(current?.durationMs ?? 0, current?.question.session_question_id)

  const loadQuestions = useCallback(async () => {
    const list = await getSessionQuestions(code)
    setQuestions(list)
    // refresh กลางเกม: กลับไปที่ข้อล่าสุดที่เปิดแล้ว
    const last = [...list].reverse().find((q) => q.started_at)
    if (last) {
      const remaining = last.closed_at ? 0 : Date.parse(last.started_at!) + last.time_limit * 1000 - Date.now()
      if (remaining <= 0) setEnded(true)
      setCurrent((value) => value ?? { question: last, durationMs: Math.max(0, remaining) })
    }
    return list
  }, [code])

  // ครูไม่ได้รับข้อมูลเก่าจาก socket จึงดึงคะแนนกับเวลาตอนเข้าหน้า (รวม refresh กลางเกม)
  const loadStandings = useCallback(async () => {
    const standings = await getLiveStandings(code)
    setClock({ ms: standings.game_remaining_ms })
    setScores((all) => ({
      ...all,
      ...Object.fromEntries(standings.players.map((p) => [String(p.room_player_id), p.total_score])),
    }))
    setWaves((all) => ({
      ...all,
      ...Object.fromEntries(standings.players.map((p) => [String(p.room_player_id), p.wave ?? 0])),
    }))
    setHps((all) => ({
      ...all,
      ...Object.fromEntries(standings.players.map((p) => [String(p.room_player_id), p.hp ?? 100])),
    }))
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
          setAutoSeconds(room.auto_next_seconds ?? null)
          await loadPlayers()
          if (room.status !== 'in_progress') return
          await loadQuestions()
          if (room.game_mode !== 'classic') await loadStandings()
          if (room.game_mode === 'coop_boss') socket.emit('boss-status')
        })
        .catch((error) => toast(errorMessage(error)))
    })
    socket.on('host-join-room-error', ({ message }) => toast(message))
    socket.on('player-list-updated', ({ players: list }) => setPlayers(list))
    socket.on('player-joined', () => { void loadPlayers().catch(() => {}) })
    socket.on('question-started', (question: LiveQuestion) => {
      setCorrect(undefined)
      setEnded(false)
      setPaused(false)
      setAnswered(0)
      setCurrent({ question, durationMs: question.time_limit * 1000 })
    })
    socket.on('score-updated', (update: { room_player_id: number | string; totalScore: number; wave?: number; hp?: number }) => {
      if (update.wave !== undefined) {
        setWaves((all) => ({ ...all, [String(update.room_player_id)]: update.wave! }))
      }
      if (update.hp !== undefined) {
        setHps((all) => ({ ...all, [String(update.room_player_id)]: update.hp! }))
      }
      setAnswered((count) => (count === null ? null : count + 1))
      setScores((all) => ({ ...all, [String(update.room_player_id)]: update.totalScore }))
      // โหมดอื่นไม่ใช้ค่านี้
      setHit((last) => ({ shot: (last?.shot ?? 0) + 1, damage: 100 }))
    })
    socket.on('question-ended', (summary: { correct_option_key: string; leaderboard: Standing[] }) => {
      setCorrect(summary.correct_option_key)
      setEnded(true)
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
    socket.on('boss-updated', setBoss)
    socket.on('game-finished', ({ leaderboard, boss: result }) => {
      setBoard(leaderboard)
      setBoss(result)
      setStatus('finished')
    })

    return () => {
      active = false
      socket.disconnect()
    }
  }, [code, toast, loadQuestions, loadStandings, navigate])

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
    if (mode === 'classic') {
      if (list[0]) openQuestion(list[0])
    } else {
      await loadStandings()
      if (mode === 'coop_boss') socketRef.current?.emit('boss-status')
    }
  })

  const next = current
    ? questions.find((q) => q.question_order === current.question.question_order + 1)
    : questions[0]
  const questionOpen = Boolean(current && !ended && timeLeft > 0)

  // โหมดอัตโนมัติ: จบข้อแล้วนับถอยหลัง ครบแล้วเปิดข้อถัดไป ข้อสุดท้ายจบเกมให้
  const counting = status === 'in_progress' && mode === 'classic' && autoSeconds !== null && ended && !paused
  const advance = useRef(() => {})
  advance.current = () => {
    if (next) openQuestion(next)
    else void run(() => finishGame(code))
  }
  useEffect(() => {
    if (!counting) return
    let left = autoSeconds!
    setNextIn(left)
    const timer = window.setInterval(() => {
      left -= 1
      setNextIn(left)
      if (left > 0) return
      window.clearInterval(timer)
      advance.current()
    }, 1000)
    return () => {
      window.clearInterval(timer)
      setNextIn(null)
    }
  }, [counting, autoSeconds, current?.question.session_question_id])
  const connected = players.filter((p) => p.connection_status === 'connected')

  if (status === 'loading') {
    return <Shell title="ห้องเกม"><div className="panel">กำลังเชื่อมต่อ...</div></Shell>
  }

  if (status === 'finished') {
    return (
      <Shell title="ผลเกม">
        <div className="panel mode-results game-result">
          <h1 className="h1">จบเกมแล้ว!</h1>
          {boss && <BossOutcome boss={boss} />}
          <Leaderboard rows={board.map(towerNote)} unit={scoreUnit(mode)} />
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

  // อันดับสดของโหมดที่ผู้เล่นเดินเกมเอง คะแนนเท่ากันได้อันดับเดียวกัน (racing ตอนจบ server ตัดสินด้วยเวลา)
  const sorted = players
    // tower defense เริ่มที่ 500 (เลือดฐาน 100 x 5)
    .map((player) => ({ ...player, total_score: scores[String(player.room_player_id)] ?? 0 }))
    .filter((player) => player.connection_status === 'connected' || player.total_score > 0)
    .sort((a, b) => b.total_score - a.total_score)
  const rows = sorted.map((player) => ({
    ...player,
    rank: sorted.findIndex((other) => other.total_score === player.total_score) + 1,
  }))

  if (mode === 'coop_boss') {
    return (
      <Shell title={`ห้อง ${code}`}>
        <BossStage
          allies={connected.map((p) => toAlly(p.room_player_id, p.player_name))}
          hit={hit}
          boss={boss}
          clock={clock ? formatClock(gameLeft) : '--:--'}
        />
        <div className="row" style={{ gap: 12, justifyContent: 'center', marginTop: 16 }}>
          <Button variant="green" size="lg" disabled={busy} onClick={() => { void run(() => finishGame(code)) }}>
            🏁 จบเกม
          </Button>
        </div>
        <div className="panel" style={{ marginTop: 16 }}><Leaderboard rows={rows} unit="ดาเมจ" /></div>
      </Shell>
    )
  }

  if (mode === 'gold_quest') {
    return (
      <Shell title={`ห้อง ${code}`}>
        <div className="banner" style={{ textAlign: 'center' }}>
          <h3>💰 Gold Quest · ผู้เล่น {connected.length} คน</h3>
          <span className="banner-code">⌛ {clock ? formatClock(gameLeft) : '--:--'}</span>
        </div>
        <div className="row" style={{ gap: 12, justifyContent: 'center', marginTop: 16 }}>
          <Button variant="green" size="lg" disabled={busy} onClick={() => { void run(() => finishGame(code)) }}>
            🏁 จบเกม
          </Button>
        </div>
        <div className="panel" style={{ marginTop: 16 }}><Leaderboard rows={rows} unit="ทอง" /></div>
      </Shell>
    )
  }

  if (mode === 'tower_defense') {
    return (
      <Shell title={`ห้อง ${code}`}>
        <div className="banner" style={{ textAlign: 'center' }}>
          <h3>🏰 Tower Defense · ผู้เล่น {connected.length} คน</h3>
          <span className="banner-code">⌛ {clock ? formatClock(gameLeft) : '--:--'}</span>
        </div>
        <div className="row" style={{ gap: 12, justifyContent: 'center', marginTop: 16 }}>
          <Button variant="green" size="lg" disabled={busy} onClick={() => { void run(() => finishGame(code)) }}>
            🏁 จบเกม
          </Button>
        </div>
        <div className="panel" style={{ marginTop: 16 }}>
          <Leaderboard
            rows={rows.map((row) => ({
              ...row,
              note: `🏰 ${hps[String(row.room_player_id)] ?? 100} · ระลอก ${waves[String(row.room_player_id)] ?? 0}/10`,
            }))}
          />
        </div>
      </Shell>
    )
  }

  if (mode === 'racing') {
    const total = questions.length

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
          timeLeft={ended ? 0 : timeLeft}
          correct={correct}
          chips={answered === null ? [] : [`ตอบแล้ว ${answered}/${connected.length}`]}
        />
      )}
      {autoSeconds !== null && ended && (
        <p className="h3" style={{ textAlign: 'center', marginTop: 12 }}>
          {paused ? '⏸ หยุดอยู่' : nextIn !== null && `${next ? 'ข้อถัดไป' : 'จบเกม'}ใน ${Math.max(0, nextIn)} วินาที`}
        </p>
      )}
      <div className="row" style={{ gap: 12, justifyContent: 'center', marginTop: 16 }}>
        {autoSeconds !== null && ended && (
          <Button variant="light" size="lg" onClick={() => setPaused((value) => !value)}>
            {paused ? '▶ นับต่อ' : '⏸ หยุดก่อน'}
          </Button>
        )}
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

/** ฉากบอสสำหรับฉายหน้าห้อง */
function BossStage({ allies, hit, boss, clock }: {
  allies: ReturnType<typeof toAlly>[]
  hit: { shot: number; damage: number } | null
  boss?: Boss
  clock: string
}) {
  const { containerRef, scale } = useStageScale()
  return (
    <div className="game-stage" ref={containerRef}>
      <div className="game-world" style={{ transform: `scale(${scale})` }}>
        <CoopBossScene state={bossSceneState(allies, hit)} />
        <div className="game-hud">
          <div className="game-hud-bar">
            <span className="game-hud-mode">Coop Boss</span>
            <span className="game-hud-timer">⌛ {clock}</span>
            <span className="game-hud-score">ผู้เล่น {allies.length} คน</span>
          </div>
        </div>
        {boss && <BossBar boss={boss} />}
      </div>
    </div>
  )
}
