import { useCallback, useEffect, useRef, useState } from 'react'
import type { Socket } from 'socket.io-client'
import type { LiveQuestion } from '../api/rooms'
import CoopBossScene from '../game/scenes/CoopBossScene'
import BossFight from '../game/BossFight'
import LiveStage, { useCountdown } from './LiveStage'
import BossBar from './BossBar'
import QuestionPage from './QuestionPage'
import type { Boss, BossHit } from './boss'
import { formatClock } from './clock'
import { REVEAL_MS } from './reveal'
import Icon from '../components/Icon'
import PhoneStage from './PhoneStage'
import { usePhonePortrait } from './useMedia'

/** เวลาโชว์ผลก่อนขอข้อถัดไป */
const FEEDBACK_MS = 1200
/** ตอบถูก: อ่านผลบนหน้าคำถาม แล้วสลับไปดูบอสโดนตี */
const CORRECT_MS = 800
const SCENE_MS = 1400
/** เผื่อให้ server นับว่าหมดเวลาหรือหมดช่วงรอแล้วจริง */
const MARGIN_MS = 300

interface CoopState {
  combo: number
  damage: number
  game_remaining_ms: number
  boss: Boss
}

interface CoopQuestion extends Omit<LiveQuestion, 'question_order' | 'started_at' | 'remaining_ms'>, CoopState {
  remaining_ms: number
}

type View =
  | { name: 'loading' }
  | { name: 'question'; question: CoopQuestion; durationMs: number }
  | { name: 'wait'; durationMs: number }
  | { name: 'hit' }

interface Props {
  socket: Socket
  started: boolean
  /** เพิ่มทุกครั้งที่เข้าห้องสำเร็จ (รวมตอนต่อกลับ) เพื่อขอสถานะใหม่ */
  joinCount: number
  /** เกมจบเพราะบอสตาย: เล่นท่าตายให้จบก่อนหน้าสรุป */
  defeated: boolean
  onDead: () => void
}

/** ผู้เล่นโหมด coop boss: ช่วยกันตีบอส ดาเมจ คอมโบ และเวลารอตัดสินที่ server */
export default function CoopPlay({ socket, started, joinCount, defeated, onDead }: Props) {
  const [view, setView] = useState<View>({ name: 'loading' })
  const [boss, setBoss] = useState<Boss | null>(null)
  const [damage, setDamage] = useState(0)
  const [combo, setCombo] = useState(0)
  const [clock, setClock] = useState<{ ms: number } | null>(null)
  const [selected, setSelected] = useState<string>()
  const [correct, setCorrect] = useState<string>()
  const [feedback, setFeedback] = useState<{ correct: boolean; text: string } | null>(null)
  const [hits, setHits] = useState<BossHit[]>([])
  const shot = useRef(0)
  const timer = useRef<number>()
  const gameLeft = useCountdown(clock?.ms ?? 0, clock)
  const viewLeft = useCountdown('durationMs' in view ? view.durationMs : 0, view)
  const phone = usePhonePortrait()

  // ตอนหลุดไม่ส่ง: socket.io จะส่งของค้างก่อน join-room ทำให้ server ปฏิเสธ
  const requestNext = useCallback(() => {
    if (socket.connected) socket.emit('coop-next')
  }, [socket])

  useEffect(() => {
    const later = (ms: number, step: () => void = requestNext) => {
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(step, ms)
    }
    /** ค่าที่ติดมากับทุกสถานะจาก server */
    const sync = (state: CoopState) => {
      window.clearTimeout(timer.current)
      setBoss(state.boss)
      setDamage(state.damage)
      setCombo(state.combo)
      setClock({ ms: state.game_remaining_ms })
      setSelected(undefined)
      setCorrect(undefined)
      setFeedback(null)
      setHits([])
    }

    const onQuestion = (question: CoopQuestion) => {
      sync(question)
      setView({ name: 'question', question, durationMs: question.remaining_ms })
    }
    const onWait = (state: CoopState & { wait_ms: number }) => {
      sync(state)
      setView({ name: 'wait', durationMs: state.wait_ms })
      later(state.wait_ms + MARGIN_MS)
    }
    const onResult = (result: { isCorrect: boolean; damage: number; combo: number; totalScore: number; wait_ms: number; correct_option_key?: string }) => {
      setDamage(result.totalScore)
      setCombo(result.combo)
      if (result.isCorrect) {
        shot.current += 1
        setHits([{ id: shot.current, damage: result.damage }])
        const bonus = result.damage > 100 ? `คอมโบ x${result.combo}! ` : ''
        setFeedback({ correct: true, text: `${bonus}ตีบอส ${result.damage}!` })
        later(CORRECT_MS, () => {
          setView({ name: 'hit' })
          later(SCENE_MS)
        })
      } else {
        setFeedback({ correct: false, text: 'ยังไม่ถูก' })
        const wait = (ms: number) => {
          setCorrect(undefined)
          setFeedback(null)
          setView({ name: 'wait', durationMs: ms })
          later(ms + MARGIN_MS)
        }
        if (!result.correct_option_key) {
          setView({ name: 'wait', durationMs: result.wait_ms })
          later(result.wait_ms + MARGIN_MS)
          return
        }
        // โชว์เฉลยบนคำถามก่อน แล้วรอส่วนที่เหลือของช่วงรอ
        setCorrect(result.correct_option_key)
        const rest = result.wait_ms - REVEAL_MS
        later(REVEAL_MS, rest > 0 ? () => wait(rest) : requestNext)
      }
    }
    const onError = ({ message }: { message: string }) => {
      // เกมกำลังจบ รอ game-finished
      if (message === 'NO_ACTIVE_GAME' || message === 'BOSS_DEFEATED') return
      if (message === 'TIME_EXPIRED') setFeedback({ correct: false, text: 'หมดเวลา!' })
      later(FEEDBACK_MS)
    }

    const events = {
      'coop-question': onQuestion,
      'coop-wait': onWait,
      'answer-result': onResult,
      'answer-error': onError,
      'boss-updated': setBoss,
    }
    Object.entries(events).forEach(([event, handler]) => socket.on(event, handler))
    return () => {
      window.clearTimeout(timer.current)
      Object.entries(events).forEach(([event, handler]) => socket.off(event, handler))
    }
  }, [socket, requestNext])

  useEffect(() => {
    if (started) requestNext()
  }, [started, joinCount, requestNext])

  // ไม่ตอบจนหมดเวลา: ขอข้อถัดไปเอง
  useEffect(() => {
    if (view.name !== 'question' || selected) return
    const timeout = window.setTimeout(requestNext, view.durationMs + MARGIN_MS)
    return () => window.clearTimeout(timeout)
  }, [view, selected, requestNext])

  const answer = (optionKey: string) => {
    if (!socket.connected || view.name !== 'question') return
    setSelected(optionKey)
    socket.emit('submit-answer', {
      sessionQuestionId: Number(view.question.session_question_id),
      selectedOptionKey: optionKey,
    })
  }

  // บอสตายแล้วไม่ต้องขอข้อใหม่ และไม่โชว์การ์ดทับฉาก
  useEffect(() => {
    if (defeated) window.clearTimeout(timer.current)
  }, [defeated])

  const fight = {
    hits,
    defeated,
    onDead,
    // ตอบผิด: บอสต่อยหนึ่งที
    attackOnMount: view.name === 'wait' && !defeated,
  }

  const status = (
    <>
      {combo > 1 && <><Icon name="local_fire_department" /> x{combo} · </>}
      <Icon name="swords" /> {damage}
      {clock && <> · <Icon name="hourglass_bottom" /> {formatClock(gameLeft)}</>}
    </>
  )

  // ตอนมีคำถามแสดงหน้าตอบเต็มหน้า ตอบเสร็จจึงสลับไปฉากเกม
  if (view.name === 'question' && !defeated) {
    return (
      <QuestionPage
        question={view.question}
        timeLeft={viewLeft}
        status={status}
        chips={boss ? [<><Icon name="skull" /> บอส {boss.hp.toLocaleString()} / {boss.max_hp.toLocaleString()}</>] : []}
        selected={selected}
        correct={correct}
        feedback={feedback}
        onAnswer={!selected && viewLeft > 0 ? answer : undefined}
      />
    )
  }

  if (phone) {
    return (
      <PhoneStage
        background="/game-art/map-boss.png"
        mode="Coop Boss"
        status={status}
        message={defeated ? null : feedback?.text ?? (view.name === 'loading'
          ? (started ? 'กำลังโหลดคำถาม...' : 'รอครูเริ่มเกม')
          : view.name === 'wait' ? `ตอบผิด คอมโบขาด · รออีก ${viewLeft} วินาที` : null)}
      >
        {boss && <BossBar boss={boss} />}
        <BossFight {...fight} />
      </PhoneStage>
    )
  }

  return (
    <LiveStage
      modeName="Coop Boss"
      scene={<CoopBossScene {...fight} />}
      timeLeft={0}
      status={status}
      feedback={defeated ? null : feedback}
    >
      {view.name === 'loading' && !defeated && (
        <div className="clear-layer">
          <div className="clear-card">
            <span className="clear-title">{started ? 'กำลังโหลดคำถาม...' : <>เข้าห้องแล้ว <Icon name="celebration" /></>}</span>
            {!started && <span className="clear-count"><Icon name="hourglass_empty" /> รอครูเริ่มเกม</span>}
          </div>
        </div>
      )}
      {view.name === 'wait' && !defeated && (
        <div className="clear-layer">
          <div className="clear-card">
            <span className="clear-title">ตอบผิด คอมโบขาด</span>
            <span className="clear-count"><Icon name="hourglass_empty" /> รออีก {viewLeft} วินาที</span>
          </div>
        </div>
      )}
      {boss && <BossBar boss={boss} />}
    </LiveStage>
  )
}
