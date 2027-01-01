import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Socket } from 'socket.io-client'
import Button from '../components/Button'
import { createSocket } from '../api/socket'
import type { LiveQuestion, PlayerSession, RoomPlayer, Standing } from '../api/rooms'
import HostScreen, { HostBoard, LobbyPlayers } from '../live/HostScreen'
import { useCountdown } from '../live/LiveStage'
import QuestionPage from '../live/QuestionPage'
import FinalBoard from '../live/FinalBoard'
import AvatarPicker from '../live/AvatarPicker'
import RacePlay from '../live/RacePlay'
import GoldPlay from '../live/GoldPlay'
import CoopPlay from '../live/CoopPlay'
import TdPlay from '../live/TdPlay'
import BossOutcome from '../live/BossOutcome'
import type { Boss } from '../live/boss'
import { scoreUnit, towerNote } from '../live/units'
import Icon from '../components/Icon'

/** เก็บใน sessionStorage: refresh แล้วกลับเข้าเกมเดิมได้ และแต่ละแท็บเป็นผู้เล่นคนละคน */
export const PLAYER_SESSION_KEY = 'playlearn_player_session'

function loadSession(): PlayerSession | null {
  try {
    return JSON.parse(sessionStorage.getItem(PLAYER_SESSION_KEY) || 'null')
  } catch {
    return null
  }
}

/** อันดับระหว่างรอของ racing และ tower defense (server ส่งให้เฉพาะคนที่เล่นจบแล้ว) */
interface BoardRow extends Standing {
  done: boolean
  /** racing = ข้อที่อยู่, tower defense = ระลอกที่ผ่านแล้ว */
  progress: number
}

interface Current {
  question: LiveQuestion
  durationMs: number
}

/** หน้าผู้เล่นทุกโหมด ไม่ต้องมีบัญชี */
export default function LivePlay() {
  const navigate = useNavigate()
  const [session] = useState(loadSession)
  const socketRef = useRef<Socket | null>(null)
  const [joinCount, setJoinCount] = useState(0)
  const [mode, setMode] = useState('')
  const [players, setPlayers] = useState<RoomPlayer[]>([])
  const [started, setStarted] = useState(false)
  const [current, setCurrent] = useState<Current | null>(null)
  const [selected, setSelected] = useState<string>()
  const [alreadyAnswered, setAlreadyAnswered] = useState(false)
  const [correct, setCorrect] = useState<string>()
  // ข้อปัจจุบันปิดแล้ว (เฉลยอาจไม่ถูกส่งมาถ้าครูปิดไว้)
  const [ended, setEnded] = useState(false)
  const [me, setMe] = useState<Standing>()
  const [score, setScore] = useState(0)
  const [feedback, setFeedback] = useState<{ correct: boolean; text: string } | null>(null)
  const [board, setBoard] = useState<Standing[] | null>(null)
  const [error, setError] = useState('')
  const [boss, setBoss] = useState<Boss>()
  // tower defense รอฉากเล่นระลอกที่ค้าง และ coop boss รอท่าตายของบอส ก่อนโชว์ผล
  const [animating, setAnimating] = useState(false)
  // racing และ tower defense: เล่นจบก่อนเพื่อน รอที่หน้าตารางอันดับ
  const [finishedTitle, setFinishedTitle] = useState<string | null>(null)
  const [boardRows, setBoardRows] = useState<BoardRow[] | null>(null)
  const waitingBoard = finishedTitle !== null && boardRows !== null
  const stopAnimating = useCallback(() => setAnimating(false), [])
  const finishRace = useCallback(() => setFinishedTitle('ตอบครบทุกข้อแล้ว'), [])
  const finishTower = useCallback((hp: number) => setFinishedTitle(hp > 0 ? 'รอดครบ 10 ระลอก' : 'ฐานแตกแล้ว'), [])
  const timeLeft = useCountdown(current?.durationMs ?? 0, current?.question.session_question_id)

  useEffect(() => {
    if (!session) {
      navigate('/join', { replace: true })
      return
    }
    const socket = createSocket()
    socketRef.current = socket
    const leave = (message: string) => {
      sessionStorage.removeItem(PLAYER_SESSION_KEY)
      setError(message)
      socket.disconnect()
    }

    socket.on('connect', () => {
      setError('')
      socket.emit('join-room', {
        roomCode: session.code,
        roomPlayerId: session.roomPlayerId,
        sessionToken: session.sessionToken,
      })
    })
    socket.on('connect_error', () => setError('เชื่อมต่อ server ไม่ได้ กำลังลองใหม่...'))
    socket.on('disconnect', (reason) => {
      if (reason !== 'io client disconnect') setError('การเชื่อมต่อหลุด กำลังต่อใหม่...')
    })
    socket.on('room-joined', ({ player, players: list }: { player: { game_mode: string; status: string }; players: RoomPlayer[] }) => {
      setMode(player.game_mode)
      setPlayers(list)
      if (player.status === 'in_progress') setStarted(true)
      setJoinCount((count) => count + 1)
    })
    socket.on('player-list-updated', ({ players: list }) => setPlayers(list))
    socket.on('player-avatar', ({ room_player_id, avatar }) => setPlayers((list) =>
      list.map((p) => (String(p.room_player_id) === String(room_player_id) ? { ...p, avatar } : p))))
    socket.on('game-started', () => setStarted(true))
    socket.on('join-room-error', ({ message }) => leave(message))
    socket.on('kicked', () => leave('คุณถูกนำออกจากห้อง'))
    socket.on('room-closed', () => leave('ห้องนี้ถูกปิดแล้ว'))
    socket.on('question-started', (question: LiveQuestion) => {
      setSelected(undefined)
      setCorrect(undefined)
      setEnded(false)
      setFeedback(null)
      setAlreadyAnswered(Boolean(question.already_answered))
      setCurrent({ question, durationMs: question.remaining_ms ?? question.time_limit * 1000 })
    })
    socket.on('answer-result', (result: { isCorrect: boolean; scoreEarned: number; totalScore: number }) => {
      setScore(result.totalScore)
      setFeedback({
        correct: result.isCorrect,
        text: result.isCorrect ? `ถูกต้อง! +${result.scoreEarned}` : 'ยังไม่ถูก',
      })
    })
    socket.on('answer-error', ({ message }) => setFeedback({ correct: false, text: message }))
    socket.on('question-ended', (result: { correct_option_key?: string; me?: Standing }) => {
      setCorrect(result.correct_option_key)
      setEnded(true)
      setMe(result.me)
      if (result.me) setScore(result.me.total_score)
    })
    socket.on('finish-board', ({ rows }: { rows: BoardRow[] }) => setBoardRows(rows))
    socket.on('game-finished', ({ leaderboard, boss: result }) => {
      sessionStorage.removeItem(PLAYER_SESSION_KEY)
      setBoss(result)
      setBoard(leaderboard)
      if (result?.defeated) setAnimating(true)
    })

    return () => {
      socket.disconnect()
    }
  }, [session, navigate])

  useEffect(() => {
    if (!board) return
    // กันค้าง เช่น แท็บถูกซ่อนจนฉากหยุดเดิน
    const timeout = window.setTimeout(() => setAnimating(false), 12000)
    return () => window.clearTimeout(timeout)
  }, [board])

  // ต่อกลับตอนรออยู่หน้าอันดับ (ฉากเกมถูกถอดแล้ว) ขอใหม่เพื่อให้ server ส่งอันดับต่อ
  useEffect(() => {
    if (waitingBoard && joinCount > 0) socketRef.current?.emit(mode === 'racing' ? 'racing-next' : 'td-next')
  }, [joinCount, waitingBoard, mode])

  if (!session) return null

  const answer = (optionKey: string) => {
    if (!current) return
    setSelected(optionKey)
    socketRef.current?.emit('submit-answer', {
      sessionQuestionId: current.question.session_question_id,
      selectedOptionKey: optionKey,
    })
  }

  const canAnswer = !selected && !alreadyAnswered && !ended && timeLeft > 0

  if (board && !animating) {
    return (
      <HostScreen
        student
        mode={mode}
        actions={<button type="button" className="hs-btn is-green" onClick={() => navigate('/join')}>เล่นอีกครั้ง</button>}
      >
        {boss && <BossOutcome boss={boss} />}
        <FinalBoard players={players} rows={board.map(towerNote)} unit={scoreUnit(mode)} meId={session.roomPlayerId} />
      </HostScreen>
    )
  }

  // ห้องรอ: หน้าตาเดียวกับจอครู จนกว่าครูจะเริ่มเกม
  if (joinCount > 0 && !started && !current && !board) {
    const connected = players.filter((p) => p.connection_status === 'connected')
    return (
      <HostScreen
        student
        mode={mode}
        center={<div className="hs-wait"><Icon name="hourglass_empty" /> รอครูเริ่มเกม</div>}
        actions={<span className="hs-room">ห้อง {session.code}</span>}
      >
        {error ? (
          <div className="panel" style={{ textAlign: 'center' }}>
            <p>{error}</p>
            <Button variant="light" onClick={() => navigate('/join')}>กลับหน้าเข้าห้อง</Button>
          </div>
        ) : (
          <>
            <AvatarPicker
              name={session.name}
              id={session.roomPlayerId}
              avatar={players.find((p) => String(p.room_player_id) === String(session.roomPlayerId))?.avatar}
              onPick={(avatar) => socketRef.current?.emit('set-avatar', { avatar })}
            />
            <div><span className="hs-pill"><Icon name="group" /> ผู้เล่น {connected.length} คน</span></div>
            <LobbyPlayers players={connected} meId={session.roomPlayerId} />
          </>
        )}
      </HostScreen>
    )
  }

  if (waitingBoard && !board) {
    const playing = boardRows.filter((row) => !row.done).length
    return (
      <HostScreen
        student
        mode={mode}
        center={<div className="hs-wait"><Icon name="hourglass_empty" /> รอเพื่อนเล่นจบ · ยังเล่นอยู่ {playing} คน</div>}
        actions={<span className="hs-room">ห้อง {session.code}</span>}
      >
        {error && <div className="panel" style={{ textAlign: 'center' }}><p>{error}</p></div>}
        <HostBoard
          title={finishedTitle}
          unit={scoreUnit(mode)}
          players={players}
          meId={session.roomPlayerId}
          rows={boardRows.map((row) => ({
            ...row,
            note: row.done ? 'จบแล้ว' : mode === 'racing' ? `ข้อ ${Math.max(1, row.progress)}` : `ระลอก ${row.progress + 1}`,
          }))}
        />
      </HostScreen>
    )
  }

  return (
    <main className="live-play" style={{ maxWidth: 1100, margin: '0 auto', padding: 20 }}>
      <div className="row-between" style={{ marginBottom: 12 }}>
        <strong>{session.name} · ห้อง {session.code}</strong>
        {me && <span className="pill">อันดับ {me.rank} · {me.total_score} คะแนน</span>}
      </div>

      <>
          {error && (
            <div className="panel" style={{ textAlign: 'center', marginBottom: 12 }}>
              <p>{error}</p>
              <Button variant="light" onClick={() => navigate('/join')}>กลับหน้าเข้าห้อง</Button>
            </div>
          )}
          {mode === 'racing' && socketRef.current ? (
            <RacePlay socket={socketRef.current} session={session} started={started} joinCount={joinCount} onFinished={finishRace} />
          ) : mode === 'gold_quest' && socketRef.current ? (
            <GoldPlay socket={socketRef.current} started={started} joinCount={joinCount} />
          ) : mode === 'coop_boss' && socketRef.current ? (
            <CoopPlay
              socket={socketRef.current}
              started={started}
              joinCount={joinCount}
              defeated={Boolean(board && boss?.defeated)}
              onDead={stopAnimating}
            />
          ) : mode === 'tower_defense' && socketRef.current ? (
            <TdPlay
              socket={socketRef.current}
              session={session}
              started={started}
              joinCount={joinCount}
              ending={Boolean(board)}
              onAnimating={setAnimating}
              onFinished={finishTower}
            />
          ) : current ? (
            <QuestionPage
              question={current.question}
              timeLeft={ended ? 0 : timeLeft}
              status={<><Icon name="star" /> {score}</>}
              chips={[
                `ข้อ ${current.question.question_order}`,
                ...(!ended && alreadyAnswered ? ['ตอบข้อนี้ไปแล้ว'] : []),
                ...(ended ? ['รอข้อถัดไป...'] : []),
              ]}
              selected={selected}
              correct={correct}
              feedback={feedback}
              onAnswer={canAnswer ? answer : undefined}
            />
          ) : (
            !error && (
              <div className="panel" style={{ textAlign: 'center', padding: 48 }}>
                <h2 className="h2">{joinCount > 0 ? <>เข้าห้องแล้ว <Icon name="celebration" /></> : 'กำลังเข้าห้อง...'}</h2>
                <p className="muted"><Icon name="hourglass_empty" /> รอครูเปิดคำถาม</p>
              </div>
            )
          )}
      </>
    </main>
  )
}
