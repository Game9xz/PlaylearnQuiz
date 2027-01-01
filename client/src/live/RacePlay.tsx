import { useCallback, useEffect, useRef, useState } from 'react'
import type { Socket } from 'socket.io-client'
import type { LiveQuestion, PlayerSession } from '../api/rooms'
import RacingScene from '../game/scenes/RacingScene'
import LiveStage, { useCountdown } from './LiveStage'
import RaceTrack from './RaceTrack'
import QuestionPage from './QuestionPage'
import { REVEAL_MS } from './reveal'
import { toRacer } from './race'
import Icon from '../components/Icon'

/** เวลาโชว์ผลก่อนขอข้อถัดไป */
const FEEDBACK_MS = 1200
/** ตอบถูก: อ่านผลบนหน้าคำถาม แล้วสลับไปดูรถขยับบนสนาม */
const CORRECT_MS = 800
const SCENE_MS = 1400

interface RaceQuestion extends LiveQuestion {
  remaining_ms: number
  question_number: number
  total_questions: number
  distance: number
}

interface Props {
  socket: Socket
  session: PlayerSession
  started: boolean
  /** เพิ่มทุกครั้งที่เข้าห้องสำเร็จ (รวมตอนต่อกลับ) เพื่อขอคำถามใหม่ */
  joinCount: number
}

/** ผู้เล่นโหมด racing: ตอบตามจังหวะของตัวเอง ระยะทางและเวลาตัดสินที่ server */
export default function RacePlay({ socket, session, started, joinCount }: Props) {
  const [current, setCurrent] = useState<{ question: RaceQuestion; durationMs: number } | null>(null)
  const [selected, setSelected] = useState<string>()
  const [correct, setCorrect] = useState<string>()
  const [feedback, setFeedback] = useState<{ correct: boolean; text: string } | null>(null)
  const [distance, setDistance] = useState(0)
  const [total, setTotal] = useState(0)
  const [done, setDone] = useState(false)
  /** กำลังโชว์สนามแข่งหลังตอบถูก */
  const [onTrack, setOnTrack] = useState(false)
  /** ระยะที่สนามวาดอยู่ ตามหลัง distance นิดหนึ่งเพื่อให้รถเลื่อนให้เห็น */
  const [trackDistance, setTrackDistance] = useState(0)
  const nextTimer = useRef<number>()
  const timeLeft = useCountdown(current?.durationMs ?? 0, current)

  // ตอนหลุดไม่ส่ง: socket.io จะส่งของค้างก่อน join-room ทำให้ server ปฏิเสธ
  const requestNext = useCallback(() => {
    if (socket.connected) socket.emit('racing-next')
  }, [socket])

  useEffect(() => {
    const later = (ms = FEEDBACK_MS, step: () => void = requestNext) => {
      window.clearTimeout(nextTimer.current)
      nextTimer.current = window.setTimeout(step, ms)
    }
    const onQuestion = (question: RaceQuestion) => {
      setSelected(undefined)
      setCorrect(undefined)
      setFeedback(null)
      setOnTrack(false)
      setDistance(question.distance)
      setTrackDistance(question.distance)
      setTotal(question.total_questions)
      setCurrent({ question, durationMs: question.remaining_ms })
    }
    const onDone = (result: { distance: number }) => {
      setDistance(result.distance)
      setCurrent(null)
      setFeedback(null)
      setDone(true)
    }
    const onResult = (result: { isCorrect: boolean; totalScore: number; correct_option_key?: string }) => {
      setCorrect(result.correct_option_key)
      setDistance(result.totalScore)
      setFeedback({ correct: result.isCorrect, text: result.isCorrect ? 'ถูกต้อง! +1 เมตร' : 'ยังไม่ถูก' })
      if (!result.isCorrect) {
        later(result.correct_option_key ? REVEAL_MS : FEEDBACK_MS)
        return
      }
      later(CORRECT_MS, () => {
        setOnTrack(true)
        later(SCENE_MS)
      })
    }
    const onError = ({ message }: { message: string }) => {
      if (message === 'NO_ACTIVE_GAME') return
      setFeedback({ correct: false, text: message === 'TIME_EXPIRED' ? 'หมดเวลา!' : message })
      later()
    }

    socket.on('racing-question', onQuestion)
    socket.on('racing-done', onDone)
    socket.on('answer-result', onResult)
    socket.on('answer-error', onError)
    return () => {
      window.clearTimeout(nextTimer.current)
      socket.off('racing-question', onQuestion)
      socket.off('racing-done', onDone)
      socket.off('answer-result', onResult)
      socket.off('answer-error', onError)
    }
  }, [socket, requestNext])

  useEffect(() => {
    if (started) requestNext()
  }, [started, joinCount, requestNext])

  // ไม่ตอบจนหมดเวลา: ขอข้อถัดไปเอง (เผื่อเวลาเล็กน้อยให้ server นับว่าหมดแล้วจริง)
  useEffect(() => {
    if (!current || selected) return
    const timer = window.setTimeout(requestNext, current.durationMs + 300)
    return () => window.clearTimeout(timer)
  }, [current, selected, requestNext])

  useEffect(() => {
    if (!onTrack) return
    const timer = window.setTimeout(() => setTrackDistance(distance), 200)
    return () => window.clearTimeout(timer)
  }, [onTrack, distance])

  const me = toRacer(session.roomPlayerId, session.name, current ? trackDistance : distance, total, true)

  if (!current) {
    return (
      <>
        <RaceTrack racers={[me]} chips={done ? [<><Icon name="sports_score" /> {distance}/{total} เมตร</>] : []} />
        <div className="panel" style={{ textAlign: 'center', marginTop: 16 }}>
          <h2 className="h2">{done ? <>ตอบครบทุกข้อแล้ว <Icon name="sports_score" /></> : <>เข้าห้องแล้ว <Icon name="celebration" /></>}</h2>
          <p className="muted">{done ? <><Icon name="hourglass_empty" /> รอคนอื่นแข่งให้จบ</> : started ? 'กำลังโหลดคำถาม...' : <><Icon name="hourglass_empty" /> รอครูเริ่มเกม</>}</p>
        </div>
      </>
    )
  }

  const { question } = current
  const answer = (optionKey: string) => {
    if (!socket.connected) return
    setSelected(optionKey)
    socket.emit('submit-answer', {
      sessionQuestionId: Number(question.session_question_id),
      selectedOptionKey: optionKey,
    })
  }

  if (onTrack) {
    return (
      <LiveStage
        modeName="Racing"
        scene={<RacingScene state={{ racers: [me] }} />}
        timeLeft={0}
        chips={[<><Icon name="sports_score" /> {distance}/{total} เมตร</>]}
        feedback={feedback}
      />
    )
  }

  return (
    <QuestionPage
      question={question}
      timeLeft={timeLeft}
      status={<><Icon name="sports_score" /> {distance}/{total} เมตร</>}
      chips={[`ข้อ ${question.question_number}/${question.total_questions}`]}
      selected={selected}
      correct={correct}
      feedback={feedback}
      onAnswer={!selected && timeLeft > 0 ? answer : undefined}
    />
  )
}
