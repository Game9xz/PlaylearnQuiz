import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import type { Socket } from 'socket.io-client'
import Swal from 'sweetalert2'
import { useToast } from '../components/Toast'
import { AUTH_EXPIRED_EVENT, errorMessage, getToken } from '../api/http'
import { createSocket } from '../api/socket'
import {
  finishGame, getLiveStandings, getPlayers, getRoom, getSessionQuestions, kickPlayer, startGame,
  type LiveQuestion, type RoomInfo, type RoomPlayer, type Standing,
} from '../api/rooms'
import { useCountdown } from '../live/LiveStage'
import QuestionPage from '../live/QuestionPage'
import HostScreen, { HostBoard, LobbyPlayers } from '../live/HostScreen'
import RaceTrack from '../live/RaceTrack'
import { toRacer } from '../live/race'
import { scoreUnit, towerNote } from '../live/units'
import FinalBoard from '../live/FinalBoard'
import { formatClock } from '../live/clock'
import CoopBossScene from '../game/scenes/CoopBossScene'
import { useStageScale } from '../game/useStageScale'
import BossBar from '../live/BossBar'
import BossOutcome from '../live/BossOutcome'
import type { Boss, BossHit } from '../live/boss'
import Icon from '../components/Icon'

/** เตือนครูก่อนห้องรอถูกปิดอัตโนมัติ */
const IDLE_WARNING_MS = 10 * 60_000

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
  // เวลาที่ server จะปิดห้องถ้ายังไม่เริ่มเกม
  const [closesAt, setClosesAt] = useState<number | null>(null)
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
  const [hits, setHits] = useState<BossHit[]>([])
  const hitId = useRef(0)
  // บอสตายแล้ว กำลังเล่นท่าตายก่อนไปหน้าสรุป
  const [dying, setDying] = useState(false)
  // บอสเดินเข้าฉากเฉพาะตอนครูกดเริ่มเกม (refresh กลางเกมไม่ต้อง)
  const [walkIn, setWalkIn] = useState(false)
  const showResult = useCallback(() => setStatus('finished'), [])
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
    socket.on('host-room-joined', ({ closesInMs }: { closesInMs: number | null }) => {
      setClosesAt(closesInMs === null ? null : Date.now() + closesInMs)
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
    socket.on('player-avatar', ({ room_player_id, avatar }) => setPlayers((list) =>
      list.map((p) => (String(p.room_player_id) === String(room_player_id) ? { ...p, avatar } : p))))
    socket.on('player-joined', () => { void loadPlayers().catch(() => {}) })
    socket.on('question-started', (question: LiveQuestion) => {
      setCorrect(undefined)
      setEnded(false)
      setPaused(false)
      setAnswered(0)
      setCurrent({ question, durationMs: question.time_limit * 1000 })
    })
    socket.on('score-updated', (update: { room_player_id: number | string; totalScore: number; damage?: number; wave?: number; hp?: number }) => {
      if (update.wave !== undefined) {
        setWaves((all) => ({ ...all, [String(update.room_player_id)]: update.wave! }))
      }
      if (update.hp !== undefined) {
        setHps((all) => ({ ...all, [String(update.room_player_id)]: update.hp! }))
      }
      setAnswered((count) => (count === null ? null : count + 1))
      setScores((all) => ({ ...all, [String(update.room_player_id)]: update.totalScore }))
      // coop boss: ยิงกระสุนหนึ่งชุดต่อหนึ่งคำตอบ
      if (update.damage) {
        const hit = { id: ++hitId.current, damage: update.damage }
        setHits((all) => [...all.slice(-29), hit])
      }
    })
    socket.on('question-ended', (summary: { correct_option_key: string; leaderboard: Standing[] }) => {
      setCorrect(summary.correct_option_key)
      setEnded(true)
      setBoard(summary.leaderboard)
    })
    socket.on('start-question-error', ({ message }) => toast(message))
    // admin ปิดห้อง ระบบปิดห้องค้าง หรือระงับบัญชี
    socket.on('room-closed', ({ reason }) => {
      toast(reason === 'idle' ? 'ห้องถูกปิดอัตโนมัติ เพราะไม่ได้เริ่มเกมภายใน 30 นาที' : 'ห้องนี้ถูกปิดโดยผู้ดูแลระบบ')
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
      if (result?.defeated) setDying(true)
      else setStatus('finished')
    })

    return () => {
      active = false
      socket.disconnect()
    }
  }, [code, toast, loadQuestions, loadStandings, navigate])

  // ยังรอเริ่มและเหลือไม่เกิน 10 นาที: เตือนครู (เข้าหน้าช้ากว่านั้นก็เตือนทันทีตามเวลาที่เหลือจริง)
  useEffect(() => {
    if (status !== 'waiting' || closesAt === null) return
    let shown = false
    const timeout = window.setTimeout(() => {
      const minutes = Math.ceil((closesAt - Date.now()) / 60_000)
      if (minutes <= 0) return
      shown = true
      void Swal.fire({
        icon: 'warning',
        title: `ห้องกำลังจะปิดในอีก ${minutes} นาที`,
        text: 'ถ้ายังไม่กดเริ่มเกม ห้องจะถูกปิดอัตโนมัติ',
        confirmButtonText: 'เข้าใจแล้ว',
      }).then(() => { shown = false })
    }, Math.max(0, closesAt - Date.now() - IDLE_WARNING_MS))
    return () => {
      window.clearTimeout(timeout)
      // เริ่มเกมหรือออกจากหน้าแล้ว ไม่ต้องค้างคำเตือนไว้
      if (shown) Swal.close()
    }
  }, [status, closesAt])

  // กันค้าง เช่น แท็บถูกซ่อนจนท่าตายไม่เดิน
  useEffect(() => {
    if (!dying) return
    const timeout = window.setTimeout(showResult, 10000)
    return () => window.clearTimeout(timeout)
  }, [dying, showResult])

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
    setWalkIn(true)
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
    return <HostScreen mode={mode}><p className="hs-empty">กำลังเชื่อมต่อ...</p></HostScreen>
  }

  if (status === 'finished') {
    return (
      <HostScreen
        mode={mode}
        actions={<button type="button" className="hs-btn is-green" onClick={() => navigate(`/history/${code}`)}>รายละเอียด</button>}
      >
        {boss && <BossOutcome boss={boss} />}
        <FinalBoard players={players} rows={board.map(towerNote)} unit={scoreUnit(mode)} />
      </HostScreen>
    )
  }

  if (status === 'waiting') {
    return (
      <HostScreen
        mode={mode}
        center={(
          <div className="hs-card">
            <small>รหัสห้อง</small>
            <div className="hs-code">{code}</div>
          </div>
        )}
        actions={(
          <button type="button" className="hs-btn is-green is-start" disabled={busy || connected.length === 0} onClick={() => { void start() }}>
            <Icon name="play_arrow" /> เริ่มเกม
          </button>
        )}
      >
        <div><span className="hs-pill"><Icon name="group" /> ผู้เล่น {connected.length} คน</span></div>
        <LobbyPlayers players={connected} onKick={(player) => { void run(() => kickPlayer(code, player.room_player_id)) }} />
      </HostScreen>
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

  const finishButton = (
    <button type="button" className="hs-btn is-green" disabled={busy || dying} onClick={() => { void run(() => finishGame(code)) }}>
      <Icon name="sports_score" /> จบเกม
    </button>
  )
  const total = questions.length
  const center = (
    <div className="hs-card">
      <small>ห้อง {code} · ผู้เล่น {connected.length} คน</small>
      <div className="hs-big">
        {mode === 'classic' ? `ข้อ ${current?.question.question_order ?? 0}/${total}`
          : mode === 'racing' ? <><Icon name="sports_score" /> {total} เมตร</>
            : <><Icon name="hourglass_bottom" /> {clock ? formatClock(gameLeft) : '--:--'}</>}
      </div>
    </div>
  )

  if (mode !== 'classic') {
    const liveRows = mode === 'tower_defense'
      ? rows.map((row) => ({
          ...row,
          note: <><Icon name="castle" /> {hps[String(row.room_player_id)] ?? 100} · ระลอก {waves[String(row.room_player_id)] ?? 0}/10</>,
        }))
      : rows
    return (
      <HostScreen mode={mode} center={center} actions={finishButton}>
        {mode === 'coop_boss' && (
          <div className="hs-scene">
            <BossStage hits={hits} boss={boss} walkIn={walkIn} defeated={dying} onDead={showResult} />
          </div>
        )}
        {mode === 'racing' && (
          <div className="hs-scene">
            <RaceTrack
              racers={rows.map((row) => toRacer(row.room_player_id, row.player_name, row.total_score, total))}
              chips={[`ผู้แข่ง ${connected.length} คน`, `เส้นชัย ${total} เมตร`]}
            />
          </div>
        )}
        <HostBoard players={players} rows={liveRows} unit={scoreUnit(mode)} />
      </HostScreen>
    )
  }

  return (
    <HostScreen
      mode={mode}
      center={center}
      actions={(
        <>
          {autoSeconds !== null && ended && (
            <button type="button" className="hs-btn" onClick={() => setPaused((value) => !value)}>
              <Icon name={paused ? 'play_arrow' : 'pause'} /> {paused ? 'นับต่อ' : 'หยุดก่อน'}
            </button>
          )}
          {next && (
            <button type="button" className="hs-btn" disabled={busy || questionOpen} onClick={() => openQuestion(next)}>
              {current ? <>ข้อถัดไป <Icon name="arrow_forward" /></> : 'เปิดข้อแรก'}
            </button>
          )}
          {finishButton}
        </>
      )}
    >
      {current && (
        <div className="hs-question">
          <QuestionPage
            question={current.question}
            timeLeft={ended ? 0 : timeLeft}
            status={answered === null ? `ผู้เล่น ${connected.length} คน` : `ตอบแล้ว ${answered}/${connected.length}`}
            correct={correct}
          />
        </div>
      )}
      {autoSeconds !== null && ended && (
        <p className="hs-note">
          {paused ? <><Icon name="pause" /> หยุดอยู่</> : nextIn !== null && `${next ? 'ข้อถัดไป' : 'จบเกม'}ใน ${Math.max(0, nextIn)} วินาที`}
        </p>
      )}
      {board.length > 0 && <HostBoard players={players} rows={board} />}
    </HostScreen>
  )
}

/** ฉากบอสสำหรับฉายหน้าห้อง */
function BossStage({ boss, ...fight }: {
  hits: BossHit[]
  walkIn: boolean
  defeated: boolean
  onDead: () => void
  boss?: Boss
}) {
  const { containerRef, scale } = useStageScale()
  return (
    <div className="game-stage" ref={containerRef}>
      <div className="game-world" style={{ transform: `scale(${scale})` }}>
        <CoopBossScene {...fight} />
        {boss && <BossBar boss={boss} />}
      </div>
    </div>
  )
}
