import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Socket } from 'socket.io-client'
import type { LiveQuestion, PlayerSession } from '../api/rooms'
import TowerDefenseScene from '../game/scenes/TowerDefenseScene'
import type { TdBridge, TdSceneState } from '../game/scenes/tdPhaserScene'
import { TD_PLACEMENT_SECONDS } from '../game/towerDefense'
import LiveStage, { useCountdown } from './LiveStage'
import { formatClock } from './clock'
import { TD_SHOP, loadPads, syncPads, towerType, type TowerSize } from './towers'

/** เวลาโชว์ผลก่อนไปขั้นถัดไป */
const FEEDBACK_MS = 1500
/** พักสั้นๆ หลังมอนตัวสุดท้ายก่อนขึ้นคำถาม */
const WAVE_PAUSE_MS = 600
const BASE_HP = 100
/** ต้องตรงกับ server ใช้คิดคะแนนระหว่างที่มอนยังเดินไม่ถึงฐาน */
const POINTS_PER_HP = 5

interface TowerState {
  hp: number
  coins: number
  power: number
  /** ดาเมจสะสม */
  dealt: number
  score: number
  towers: Record<TowerSize, number>
  wave: number
  total_waves: number
  game_remaining_ms: number
}

interface TdQuestion extends Omit<LiveQuestion, 'question_order' | 'started_at' | 'remaining_ms'>, TowerState {
  remaining_ms: number
}

interface BuildState extends TowerState {
  next_wave_power: number
  shop: Record<TowerSize, { cost: number; power: number }>
}

interface WaveResult extends TowerState {
  wave_number: number
  enemy_power: number
  damage: number
}

type View =
  | { name: 'loading' }
  | { name: 'question'; question: TdQuestion; durationMs: number }
  | { name: 'build'; build: BuildState }
  | { name: 'wave' }
  | { name: 'done' }

interface Props {
  socket: Socket
  session: PlayerSession
  started: boolean
  /** เพิ่มทุกครั้งที่เข้าห้องสำเร็จ (รวมตอนต่อกลับ) เพื่อขอสถานะใหม่ */
  joinCount: number
  /** เกมจบแล้ว เร่งระลอกที่ค้างให้จบ */
  ending: boolean
  onAnimating: (animating: boolean) => void
}

/** ผู้เล่นโหมด Tower Defense: เหรียญ ป้อม และผลของระลอกตัดสินที่ server ฉากแค่เล่นภาพตามผล */
export default function TdPlay({ socket, session, started, joinCount, ending, onAnimating }: Props) {
  const [view, setView] = useState<View>({ name: 'loading' })
  const [state, setState] = useState<TowerState>()
  const [clock, setClock] = useState<{ ms: number } | null>(null)
  const [selected, setSelected] = useState<string>()
  const [feedback, setFeedback] = useState<{ correct: boolean; text: string } | null>(null)
  /** ป้อมที่เลือกแล้ว รอแตะจุดวาง */
  const [pending, setPending] = useState<TowerSize | null>(null)
  const [buying, setBuying] = useState(false)
  const [monsters, setMonsters] = useState(0)
  const [spawning, setSpawning] = useState(false)
  /** ดาเมจที่ server ตัดสินแล้วแต่มอนยังเดินไม่ถึงฐาน */
  const [incoming, setIncoming] = useState(0)

  const timer = useRef<number>()
  const sending = useRef(false)
  const slot = useRef<{ pad: number; size: TowerSize } | null>(null)
  const pads = useRef(loadPads(session.roomPlayerId))
  const scene = useRef<TdSceneState>({ pads: pads.current, waveToken: 0, wave: 0, awaitingClear: false })
  const pendingRef = useRef(pending)
  pendingRef.current = pending

  const gameLeft = useCountdown(clock?.ms ?? 0, clock)
  const timeLeft = useCountdown(view.name === 'question' ? view.durationMs : 0, view)
  const building = view.name === 'build'
  const buildLeft = useCountdown(building ? TD_PLACEMENT_SECONDS * 1000 : 0, view)

  const busy = spawning || monsters > 0
  // ระหว่างระลอกบุกไม่มีคำถาม จึงเร่งมอนให้จบเร็ว (ฉากเร่งความเร็วเมื่อ awaitingClear)
  scene.current.awaitingClear = ending || view.name === 'wave' || (view.name === 'done' && busy)

  // ตอนหลุดไม่ส่ง: socket.io จะส่งของค้างก่อน join-room ทำให้ server ปฏิเสธ
  const requestNext = useCallback(() => {
    if (socket.connected) socket.emit('td-next')
  }, [socket])

  const sendWave = useCallback(() => {
    if (!socket.connected || sending.current) return
    sending.current = true
    socket.emit('td-wave')
  }, [socket])

  const buy = useCallback((pad: number) => {
    const size = pendingRef.current
    if (!size || slot.current || sending.current || !socket.connected) return
    slot.current = { pad, size }
    setBuying(true)
    socket.emit('td-buy', { tower: size })
  }, [socket])

  const bridge = useMemo<TdBridge>(() => ({
    getState: () => scene.current,
    onLeak: (damage = 0) => setIncoming((value) => Math.max(0, value - damage)),
    onPadTap: buy,
    onMonstersChange: (count) => {
      setMonsters(count)
      if (count > 0) setSpawning(false)
    },
  }), [buy])

  useEffect(() => {
    onAnimating(busy)
    return () => onAnimating(false)
  }, [busy, onAnimating])

  useEffect(() => {
    const later = (step: () => void) => {
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(step, FEEDBACK_MS)
    }
    const apply = (next: TowerState) => {
      setState(next)
      setClock({ ms: next.game_remaining_ms })
      scene.current.pads = pads.current = syncPads(session.roomPlayerId, pads.current, next.towers)
    }
    /** server ส่งสถานะใหม่มา ล้างของค้างจากขั้นก่อน */
    const show = (next: View, data: TowerState) => {
      window.clearTimeout(timer.current)
      apply(data)
      sending.current = false
      slot.current = null
      setBuying(false)
      setPending(null)
      setSelected(undefined)
      setFeedback(null)
      setView(next)
    }

    const onQuestion = (question: TdQuestion) =>
      show({ name: 'question', question, durationMs: question.remaining_ms }, question)
    const onBuild = (build: BuildState) => show({ name: 'build', build }, build)
    const onDone = (data: TowerState) => show({ name: 'done' }, data)
    const onResult = (result: { isCorrect: boolean; coinsEarned: number; coins: number }) => {
      setState((old) => old && { ...old, coins: result.coins })
      setFeedback({
        correct: result.isCorrect,
        text: result.isCorrect ? `ถูกต้อง! +${result.coinsEarned} เหรียญ` : 'ยังไม่ถูก',
      })
      later(requestNext)
    }
    const onBought = (data: TowerState) => {
      const placed = slot.current
      if (placed) {
        // วางตรงจุดที่แตะก่อน syncPads จึงไม่ไปเลือกจุดให้เอง
        const next = pads.current.map((pad, index) => (
          index === placed.pad ? { ...pad, stack: { ...pad.stack, [placed.size]: pad.stack[placed.size] + 1 } } : pad
        ))
        pads.current = next
      }
      slot.current = null
      setBuying(false)
      setPending(null)
      apply(data)
    }
    const onWave = (result: WaveResult) => {
      apply(result)
      setIncoming((value) => value + result.damage)
      setSpawning(true)
      scene.current.wave = result.wave_number
      scene.current.verdict = { damage: result.damage, enemyPower: result.enemy_power }
      scene.current.waveToken += 1
      setPending(null)
      setView({ name: 'wave' })
      setFeedback({
        correct: result.damage === 0,
        text: result.damage === 0 ? `ระลอก ${result.wave_number} บุก! ป้อมรับอยู่` : `ระลอก ${result.wave_number} บุก! ฐานจะโดน ${result.damage}`,
      })
      // ข้อถัดไปขอเมื่อมอนหมดสนาม
      window.clearTimeout(timer.current)
    }
    const onError = ({ message }: { message: string }) => {
      if (message === 'NO_ACTIVE_GAME') return
      if (message === 'TIME_EXPIRED') setFeedback({ correct: false, text: 'หมดเวลา!' })
      // สถานะไม่ตรงกับ server (เช่น เปิดสองแท็บ) ขอใหม่
      later(requestNext)
    }

    const events = {
      'td-question': onQuestion,
      'td-build': onBuild,
      'td-done': onDone,
      'td-bought': onBought,
      'td-wave-result': onWave,
      'answer-result': onResult,
      'answer-error': onError,
    }
    Object.entries(events).forEach(([event, handler]) => socket.on(event, handler))
    return () => {
      window.clearTimeout(timer.current)
      Object.entries(events).forEach(([event, handler]) => socket.off(event, handler))
    }
  }, [socket, session.roomPlayerId, requestNext])

  const waving = useRef(false)
  waving.current = view.name === 'wave'

  useEffect(() => {
    // ต่อกลับกลางระลอก: ให้ effect ด้านล่างขอข้อถัดไปหลังมอนหมด
    if (started && !waving.current) requestNext()
  }, [started, joinCount, requestNext])

  // ไม่ตอบจนหมดเวลา: ขอข้อถัดไปเอง (เผื่อเวลาเล็กน้อยให้ server นับว่าหมดแล้วจริง)
  useEffect(() => {
    if (view.name !== 'question' || selected) return
    const timeout = window.setTimeout(requestNext, view.durationMs + 300)
    return () => window.clearTimeout(timeout)
  }, [view, selected, requestNext])

  // มอนหมดสนามแล้วค่อยขอข้อถัดไป เวลาตอบจึงไม่เดินระหว่างระลอก
  useEffect(() => {
    if (view.name !== 'wave' || busy || ending) return
    const timeout = window.setTimeout(requestNext, WAVE_PAUSE_MS)
    return () => window.clearTimeout(timeout)
  }, [view, busy, ending, joinCount, requestNext])

  // หมดเวลาวางป้อม ปล่อยศัตรูเอง
  useEffect(() => {
    if (!building || ending) return
    const timeout = window.setTimeout(sendWave, TD_PLACEMENT_SECONDS * 1000)
    return () => window.clearTimeout(timeout)
  }, [view, building, ending, sendWave])

  const answer = (optionKey: string) => {
    if (!socket.connected || view.name !== 'question') return
    setSelected(optionKey)
    socket.emit('submit-answer', {
      sessionQuestionId: Number(view.question.session_question_id),
      selectedOptionKey: optionKey,
    })
  }

  const hp = state ? Math.min(BASE_HP, Math.round(state.hp + incoming)) : BASE_HP

  return (
    <LiveStage
      modeName="Tower Defense"
      scene={<TowerDefenseScene bridge={bridge} />}
      question={view.name === 'question' ? view.question : undefined}
      timeLeft={timeLeft}
      status={`🏰 ${hp} · 🪙 ${state?.coins ?? 0}${clock ? ` · ⌛ ${formatClock(gameLeft)}` : ''}`}
      chips={state ? [
        `ระลอก ${state.wave}/${state.total_waves}`,
        `🗼 พลังป้อม ${state.power}`,
        `⚔️ ดาเมจ ${state.dealt}`,
        `⭐ คะแนน ${state.score}`,
      ] : []}
      selected={selected}
      feedback={feedback}
      onAnswer={!selected && timeLeft > 0 ? answer : undefined}
    >
      {view.name === 'loading' && (
        <div className="clear-layer">
          <div className="clear-card">
            <span className="clear-title">{started ? 'กำลังโหลดคำถาม...' : 'เข้าห้องแล้ว 🎉'}</span>
            {!started && <span className="clear-count">⏳ รอครูเริ่มเกม</span>}
          </div>
        </div>
      )}

      {view.name === 'build' && !ending && (
        <div className="placement-layer">
          <div className="placement-card">
            <div className="placement-head">
              <h3 className="placement-title">
                {pending ? 'เลือกจุดวางป้อม' : 'สร้างป้อม'} · เหรียญ 🪙 {state?.coins}
              </h3>
              <span className={`placement-timer${buildLeft <= 5 ? ' is-low' : ''}`}>⏳ {buildLeft}s</span>
            </div>
            <p className="placement-hint">
              {pending
                ? 'แตะวงกลมเพื่อวางป้อม (วางซ้อนจุดเดิมได้)'
                : `ระลอกถัดไปแรง ${view.build.next_wave_power} · พลังป้อม ${state?.power ?? 0} = ดาเมจที่จะได้ · จบเกมได้โบนัสเลือดฐาน × ${POINTS_PER_HP}`}
            </p>
            {pending ? (
              <div className="placement-actions">
                <button type="button" className="placement-back" disabled={buying} onClick={() => setPending(null)}>← กลับไปเลือกรูปแบบ</button>
                <button type="button" className="placement-skip" disabled={buying} onClick={sendWave}>ไปต่อ → Wave</button>
              </div>
            ) : (
              <>
                <div className="tower-shop">
                  {TD_SHOP.map((size) => {
                    const tower = towerType(size)
                    const price = view.build.shop[size]
                    return (
                      <button
                        key={size}
                        type="button"
                        className="tower-option"
                        disabled={(state?.coins ?? 0) < price.cost}
                        onClick={() => setPending(size)}
                      >
                        <img src={tower.sprite} alt="" />
                        <span className="tower-name">{tower.name}</span>
                        <span className="tower-cost">🪙 {price.cost}</span>
                        <span className="tower-damage">พลัง {price.power}</span>
                      </button>
                    )
                  })}
                </div>
                <button type="button" className="placement-skip" onClick={sendWave}>ไปต่อ → Wave</button>
              </>
            )}
          </div>
        </div>
      )}

      {view.name === 'done' && (
        <div className="clear-layer">
          <div className="clear-card">
            {busy ? (
              <span className="clear-title">🌀 เคลียร์มอนที่เหลือ!</span>
            ) : (
              <>
                <span className="clear-title">{hp > 0 ? '🎉 รอดครบ 10 ระลอก' : '💥 ฐานแตกแล้ว'}</span>
                <span className="clear-count">คะแนน {state?.score ?? 0} · รอเพื่อนเล่นจบ</span>
              </>
            )}
          </div>
        </div>
      )}
    </LiveStage>
  )
}
