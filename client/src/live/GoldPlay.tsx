import { useCallback, useEffect, useRef, useState } from 'react'
import type { Socket } from 'socket.io-client'
import type { LiveQuestion } from '../api/rooms'
import GoldQuestScene, { type ChestReward } from '../game/scenes/GoldQuestScene'
import { useToast } from '../components/Toast'
import LiveStage, { useCountdown } from './LiveStage'
import QuestionPage from './QuestionPage'
import { REVEAL_MS } from './reveal'
import { formatClock } from './clock'
import Icon from '../components/Icon'
import PhoneStage from './PhoneStage'
import { usePhonePortrait } from './useMedia'

/** เวลาโชว์ผลก่อนไปขั้นถัดไป */
const FEEDBACK_MS = 1500

interface GoldState {
  gold: number
  game_remaining_ms: number
}

interface GoldQuestion extends Omit<LiveQuestion, 'question_order' | 'started_at' | 'remaining_ms'>, GoldState {
  remaining_ms: number
}

interface Target {
  room_player_id: number | string
  player_name: string
  gold: number
}

type View =
  | { name: 'loading' }
  | { name: 'question'; question: GoldQuestion; durationMs: number }
  | { name: 'chest' }
  | { name: 'steal'; targets: Target[] }

interface Props {
  socket: Socket
  started: boolean
  /** เพิ่มทุกครั้งที่เข้าห้องสำเร็จ (รวมตอนต่อกลับ) เพื่อขอสถานะใหม่ */
  joinCount: number
}

/** ผู้เล่นโหมด Gold Quest: ตอบถูกได้เปิดหีบ ผลหีบ ทอง และเวลาตัดสินที่ server */
export default function GoldPlay({ socket, started, joinCount }: Props) {
  const { toast } = useToast()
  const [view, setView] = useState<View>({ name: 'loading' })
  const [gold, setGold] = useState(0)
  const [clock, setClock] = useState<{ ms: number } | null>(null)
  const [selected, setSelected] = useState<string>()
  /** ส่งคำสั่งเปิดหีบหรือขโมยไปแล้ว กันกดซ้ำ */
  const [picked, setPicked] = useState(false)
  const [correct, setCorrect] = useState<string>()
  const [opened, setOpened] = useState<{ chest: number; reward: ChestReward }>()
  const pickedChest = useRef(0)
  const [feedback, setFeedback] = useState<{ correct: boolean; text: string } | null>(null)
  const timer = useRef<number>()
  const gameLeft = useCountdown(clock?.ms ?? 0, clock)
  const timeLeft = useCountdown(view.name === 'question' ? view.durationMs : 0, view)
  const phone = usePhonePortrait()

  // ตอนหลุดไม่ส่ง: socket.io จะส่งของค้างก่อน join-room ทำให้ server ปฏิเสธ
  const requestNext = useCallback(() => {
    if (socket.connected) socket.emit('gold-next')
  }, [socket])

  useEffect(() => {
    const later = (step: () => void, ms = FEEDBACK_MS) => {
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(step, ms)
    }
    /** server ส่งสถานะใหม่มา ล้างของค้างจากขั้นก่อน */
    const show = (next: View, state?: Partial<GoldState>) => {
      window.clearTimeout(timer.current)
      if (state?.gold !== undefined) setGold(state.gold)
      if (state?.game_remaining_ms !== undefined) setClock({ ms: state.game_remaining_ms })
      setSelected(undefined)
      setPicked(false)
      setOpened(undefined)
      setCorrect(undefined)
      setFeedback(null)
      setView(next)
    }

    const onQuestion = (question: GoldQuestion) =>
      show({ name: 'question', question, durationMs: question.remaining_ms }, question)
    const onChests = (state: GoldState) => show({ name: 'chest' }, state)
    // หลังเปิดได้หีบขโมย ต้องรอให้อ่านผลหีบก่อน แต่ตอนต่อกลับให้แสดงทันที (มีทองติดมาด้วย)
    const onTargets = ({ targets, ...state }: { targets: Target[] } & Partial<GoldState>) => {
      const open = () => show({ name: 'steal', targets }, state)
      if (state.gold === undefined) later(open)
      else open()
    }
    const onResult = (result: { isCorrect: boolean; totalScore: number; correct_option_key?: string }) => {
      setCorrect(result.correct_option_key)
      setGold(result.totalScore)
      setFeedback({
        correct: result.isCorrect,
        text: result.isCorrect ? 'ถูกต้อง! เลือกหีบ 1 ใบ' : 'ยังไม่ถูก',
      })
      later(result.isCorrect ? () => show({ name: 'chest' }) : requestNext, result.correct_option_key ? REVEAL_MS : FEEDBACK_MS)
    }
    const onChest = (result: { reward: ChestReward; amount: number; totalScore: number }) => {
      setGold(result.totalScore)
      setOpened({ chest: pickedChest.current, reward: result.reward })
      const text = {
        gold: `ได้ ${result.amount} ทอง!`,
        steal: 'ได้สิทธิ์ขโมยทอง!',
        nothing: 'หีบว่างเปล่า',
      }[result.reward]
      setFeedback({ correct: result.reward !== 'nothing', text })
      if (result.reward !== 'steal') later(requestNext)
    }
    const onSteal = (result: { amount: number; totalScore: number }) => {
      setGold(result.totalScore)
      setFeedback({ correct: true, text: `ขโมยมาได้ ${result.amount} ทอง!` })
      later(requestNext)
    }
    const onStolen = (result: { by: string; amount: number; totalScore: number }) => {
      setGold(result.totalScore)
      if (result.amount > 0) toast(`${result.by} ขโมยทองของคุณไป ${result.amount}`)
    }
    const onError = ({ message }: { message: string }) => {
      if (message === 'NO_ACTIVE_GAME') return
      if (message === 'TIME_EXPIRED') setFeedback({ correct: false, text: 'หมดเวลา!' })
      // สถานะไม่ตรงกับ server (เช่น เปิดสองแท็บ) ขอใหม่
      later(requestNext)
    }

    const events = {
      'gold-question': onQuestion,
      'gold-chests': onChests,
      'gold-targets': onTargets,
      'answer-result': onResult,
      'gold-chest-result': onChest,
      'gold-steal-result': onSteal,
      'gold-stolen': onStolen,
      'answer-error': onError,
    }
    Object.entries(events).forEach(([event, handler]) => socket.on(event, handler))
    return () => {
      window.clearTimeout(timer.current)
      Object.entries(events).forEach(([event, handler]) => socket.off(event, handler))
    }
  }, [socket, requestNext, toast])

  useEffect(() => {
    if (started) requestNext()
  }, [started, joinCount, requestNext])

  // ไม่ตอบจนหมดเวลา: ขอข้อถัดไปเอง (เผื่อเวลาเล็กน้อยให้ server นับว่าหมดแล้วจริง)
  useEffect(() => {
    if (view.name !== 'question' || selected) return
    const timeout = window.setTimeout(requestNext, view.durationMs + 300)
    return () => window.clearTimeout(timeout)
  }, [view, selected, requestNext])

  const openChest = (chest: number) => {
    if (!socket.connected || picked) return
    setPicked(true)
    pickedChest.current = chest
    socket.emit('gold-open-chest', { chest })
  }
  const steal = (roomPlayerId: number | string) => {
    if (!socket.connected || picked) return
    setPicked(true)
    socket.emit('gold-steal', { roomPlayerId })
  }
  const answer = (optionKey: string) => {
    if (!socket.connected || view.name !== 'question') return
    setSelected(optionKey)
    socket.emit('submit-answer', {
      sessionQuestionId: Number(view.question.session_question_id),
      selectedOptionKey: optionKey,
    })
  }

  const status = <><Icon name="paid" /> {gold} ทอง{clock && <> · <Icon name="hourglass_bottom" /> {formatClock(gameLeft)}</>}</>

  // ตอนมีคำถามแสดงหน้าตอบเต็มหน้า ตอบเสร็จจึงสลับไปฉากเกม
  if (view.name === 'question') {
    return (
      <QuestionPage
        question={view.question}
        timeLeft={timeLeft}
        status={status}
        selected={selected}
        correct={correct}
        feedback={feedback}
        onAnswer={!selected && timeLeft > 0 ? answer : undefined}
      />
    )
  }

  if (phone) {
    const rewardArt = { gold: 2, steal: 3, nothing: 4 }
    const choosing = view.name === 'chest' && !picked && !feedback
    return (
      <PhoneStage
        background="/game-art/map-chest.png"
        mode="Gold Quest"
        status={status}
        message={feedback?.text ?? (view.name === 'loading'
          ? (started ? 'กำลังโหลดคำถาม...' : 'รอครูเริ่มเกม')
          : view.name === 'steal' ? 'เลือกคนที่จะขโมยทอง' : choosing ? 'ตอบถูก! เลือกหีบ 1 ใบ' : null)}
      >
        {view.name === 'chest' && (opened ? (
          <img className="pstage-reward" src={`/game-art/gold-quest/${rewardArt[opened.reward]}.png`} alt="" />
        ) : (
          <div className="pstage-chests">
            {[1, 2, 3].map((chest) => (
              <button key={chest} type="button" aria-label={`เปิดหีบใบที่ ${chest}`} disabled={!choosing} onClick={() => openChest(chest)}>
                <img src="/game-art/gold-quest/1.png" alt="" />
              </button>
            ))}
          </div>
        ))}
        {view.name === 'steal' && !feedback && (
          <div className="pstage-targets">
            {view.targets.map((target) => (
              <button key={target.room_player_id} type="button" disabled={picked} onClick={() => steal(target.room_player_id)}>
                <span>{target.player_name}</span>
                <span><Icon name="paid" /> {target.gold}</span>
              </button>
            ))}
          </div>
        )}
      </PhoneStage>
    )
  }

  return (
    <LiveStage
      modeName="Gold Quest"
      scene={(
        <GoldQuestScene
          state={{ chestPhase: view.name === 'chest' && !picked }}
          opened={opened}
          onPickChest={openChest}
        />
      )}
      timeLeft={0}
      status={status}
      feedback={feedback}
    >
      {view.name === 'loading' && (
        <div className="clear-layer">
          <div className="clear-card">
            <span className="clear-title">{started ? 'กำลังโหลดคำถาม...' : <>เข้าห้องแล้ว <Icon name="celebration" /></>}</span>
            {!started && <span className="clear-count"><Icon name="hourglass_empty" /> รอครูเริ่มเกม</span>}
          </div>
        </div>
      )}
      {view.name === 'chest' && !picked && !feedback && (
        <div className="clear-layer">
          <div className="clear-card">
            <span className="clear-title">ตอบถูก! เลือกหีบ 1 ใบ <Icon name="redeem" /></span>
          </div>
        </div>
      )}
      {view.name === 'steal' && !feedback && (
        <div className="placement-layer">
          <div className="placement-card">
            <div className="placement-head">
              <h3 className="placement-title"><Icon name="person_search" /> เลือกคนที่จะขโมยทอง</h3>
            </div>
            <div className="tower-shop">
              {view.targets.map((target) => (
                <button
                  key={target.room_player_id}
                  type="button"
                  className="tower-option"
                  disabled={picked}
                  onClick={() => steal(target.room_player_id)}
                >
                  <span className="tower-name">{target.player_name}</span>
                  <span className="tower-cost"><Icon name="paid" /> {target.gold}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </LiveStage>
  )
}
