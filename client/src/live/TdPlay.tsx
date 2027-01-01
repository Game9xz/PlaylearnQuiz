import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Socket } from 'socket.io-client'
import type { LiveQuestion, PlayerSession } from '../api/rooms'
import TowerDefenseScene from '../game/scenes/TowerDefenseScene'
import type { TdBridge, TdSceneState } from '../game/scenes/tdPhaserScene'
import { TD_BUILD_TILES, TD_COLS, TD_MAX_LEVEL, TD_PLACEMENT_SECONDS } from '../game/towerDefense'
import LiveStage, { useCountdown } from './LiveStage'
import { formatClock } from './clock'
import QuestionPage from './QuestionPage'
import { REVEAL_MS } from './reveal'
import { usePhoneLandscape, usePhonePortrait } from './useMedia'
import { LEVEL_NAMES, TD_SHOP, toSceneTower, towerType, type LiveTower, type TowerSize } from './towers'

/** เวลาโชว์ผลก่อนไปขั้นถัดไป */
const FEEDBACK_MS = 1500
/** พักสั้นๆ หลังมอนตัวสุดท้ายก่อนขึ้นคำถาม */
const WAVE_PAUSE_MS = 600
const BASE_HP = 100

interface TowerState {
  hp: number
  coins: number
  power: number
  /** ดาเมจสะสม */
  dealt: number
  score: number
  towers: LiveTower[]
  wave: number
  total_waves: number
  game_remaining_ms: number
}

interface TdQuestion extends Omit<LiveQuestion, 'question_order' | 'started_at' | 'remaining_ms'>, TowerState {
  remaining_ms: number
}

interface BuildState extends TowerState {
  next_wave_power: number
  /** power = พลังที่เลเวล 1, 2, 3 */
  shop: Record<TowerSize, { cost: number; power: number[] }>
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
  /** เล่นครบหรือฐานแตกแล้ว และมอนบนแมพหมดแล้ว */
  onFinished: (hp: number) => void
}

/** ผู้เล่นโหมด Tower Defense: เหรียญ ป้อม และผลของระลอกตัดสินที่ server ฉากแค่เล่นภาพตามผล */
export default function TdPlay({ socket, started, joinCount, ending, onAnimating, onFinished }: Props) {
  const [view, setView] = useState<View>({ name: 'loading' })
  const [state, setState] = useState<TowerState>()
  const [clock, setClock] = useState<{ ms: number } | null>(null)
  const [selected, setSelected] = useState<string>()
  const [correct, setCorrect] = useState<string>()
  const [feedback, setFeedback] = useState<{ correct: boolean; text: string } | null>(null)
  /** ป้อมที่เลือกแล้ว รอแตะช่องวาง */
  const [pending, setPending] = useState<TowerSize | null>(null)
  /** ช่องที่แตะอยู่: ช่องที่จะวาง หรือป้อมที่จะอัปเกรด */
  const [picked, setPicked] = useState<number | null>(null)
  const [buying, setBuying] = useState(false)
  const [monsters, setMonsters] = useState(0)
  const [spawning, setSpawning] = useState(false)
  /** ดาเมจที่ server ตัดสินแล้วแต่มอนยังเดินไม่ถึงฐาน */
  const [incoming, setIncoming] = useState(0)

  const timer = useRef<number>()
  const sending = useRef(false)
  /** ส่งคำสั่งซื้อหรืออัปเกรดไปแล้ว รอ server ตอบ */
  const inFlight = useRef(false)
  const scene = useRef<TdSceneState>({ towers: [], highlight: [], preview: null, waveToken: 0, wave: 0, awaitingClear: false })
  /** ค่าล่าสุดให้ onTileTap อ่าน โดยไม่ต้องสร้าง bridge (และฉาก) ใหม่ */
  const tap = useRef({ building: false, pending, picked, towers: [] as LiveTower[] })

  const gameLeft = useCountdown(clock?.ms ?? 0, clock)
  const timeLeft = useCountdown(view.name === 'question' ? view.durationMs : 0, view)
  const building = view.name === 'build'
  const landscape = usePhoneLandscape()
  const portrait = usePhonePortrait()
  /** หมุนจอไม่ได้ (เช่น ล็อกการหมุนไว้) ขอเล่นแนวตั้งต่อ */
  const [keepPortrait, setKeepPortrait] = useState(false)
  const buildLeft = useCountdown(building ? TD_PLACEMENT_SECONDS * 1000 : 0, view)

  const busy = spawning || monsters > 0
  const towers = state?.towers ?? []
  tap.current = { building, pending, picked, towers }
  const pickedTower = towers.find((tower) => tower.tile === picked)
  scene.current.towers = towers.map(toSceneTower)
  scene.current.highlight = building && pending
    ? TD_BUILD_TILES.filter((tile) => !towers.some((tower) => tower.tile === tile))
    : []
  scene.current.preview = !building || picked === null ? null
    : pickedTower ? { ...toSceneTower(pickedTower), ghost: false }
      : pending ? { ...toSceneTower({ tile: picked, type: pending, level: 1 }), ghost: true }
        : null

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

  const send = useCallback((event: 'td-buy' | 'td-upgrade', payload: { tower?: TowerSize; tile: number }) => {
    if (inFlight.current || sending.current || !socket.connected) return
    inFlight.current = true
    setBuying(true)
    socket.emit(event, payload)
  }, [socket])

  const tapTile = useCallback((tile: number) => {
    const now = tap.current
    if (!now.building || inFlight.current) return
    const occupied = (at: number) => now.towers.some((tower) => tower.tile === at)

    if (now.pending) {
      if (!TD_BUILD_TILES.includes(tile) || occupied(tile)) return
      // แตะช่องเดิมซ้ำ = ยืนยันวาง
      if (now.picked === tile) send('td-buy', { tower: now.pending, tile })
      else setPicked(tile)
      return
    }
    // ภาพป้อมสูงเกินหนึ่งช่อง แตะส่วนบนก็นับเป็นป้อมช่องล่าง
    const found = [tile, tile + TD_COLS].find(occupied)
    setPicked(found ?? null)
  }, [send])

  const bridge = useMemo<TdBridge>(() => ({
    getState: () => scene.current,
    onLeak: (damage = 0) => setIncoming((value) => Math.max(0, value - damage)),
    onTileTap: tapTile,
    onMonstersChange: (count) => {
      setMonsters(count)
      if (count > 0) setSpawning(false)
    },
  }), [tapTile])

  useEffect(() => {
    onAnimating(busy)
    return () => onAnimating(false)
  }, [busy, onAnimating])

  useEffect(() => {
    const later = (step: () => void, ms = FEEDBACK_MS) => {
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(step, ms)
    }
    const apply = (next: TowerState) => {
      setState(next)
      setClock({ ms: next.game_remaining_ms })
    }
    /** server ส่งสถานะใหม่มา ล้างของค้างจากขั้นก่อน */
    const show = (next: View, data: TowerState) => {
      window.clearTimeout(timer.current)
      apply(data)
      sending.current = false
      inFlight.current = false
      setBuying(false)
      setPending(null)
      setPicked(null)
      setSelected(undefined)
      setCorrect(undefined)
      setFeedback(null)
      setView(next)
    }

    const onQuestion = (question: TdQuestion) =>
      show({ name: 'question', question, durationMs: question.remaining_ms }, question)
    const onBuild = (build: BuildState) => show({ name: 'build', build }, build)
    const onDone = (data: TowerState) => show({ name: 'done' }, data)
    const onResult = (result: { isCorrect: boolean; coinsEarned: number; coins: number; correct_option_key?: string }) => {
      setCorrect(result.correct_option_key)
      setState((old) => old && { ...old, coins: result.coins })
      setFeedback({
        correct: result.isCorrect,
        text: result.isCorrect ? `ถูกต้อง! +${result.coinsEarned} เหรียญ` : 'ยังไม่ถูก',
      })
      later(requestNext, result.correct_option_key ? REVEAL_MS : FEEDBACK_MS)
    }
    const onBought = (data: TowerState) => {
      inFlight.current = false
      setBuying(false)
      // ซื้อใหม่กลับไปหน้าร้าน อัปเกรดยังเลือกป้อมเดิมไว้
      if (tap.current.pending) setPicked(null)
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
      setPicked(null)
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
  }, [socket, requestNext])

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

  const status = `🏰 ${hp} · 🪙 ${state?.coins ?? 0}${clock ? ` · ⌛ ${formatClock(gameLeft)}` : ''}`
  const chips = state ? [
    `ระลอก ${state.wave}/${state.total_waves}`,
    `🗼 พลังป้อม ${state.power}`,
    `⚔️ ดาเมจ ${state.dealt}`,
    `⭐ คะแนน ${state.score}`,
  ] : []

  const finished = view.name === 'done' && !busy && !ending
  useEffect(() => {
    if (finished) onFinished(hp)
  }, [finished, hp, onFinished])

  const controls = view.name === 'build' && !ending && (
    <div className="placement-card is-compact">
      <span className={`placement-timer${buildLeft <= 5 ? ' is-low' : ''}`}>⏳ {buildLeft}s</span>
      {pending ? (
        <>
          <span className="placement-hint">
            {picked === null
              ? `${towerType(pending).name}: แตะช่องที่สว่าง`
              : 'แตะช่องเดิมอีกครั้งเพื่อวาง'}
          </span>
          {picked !== null && (
            <button type="button" className="placement-skip" disabled={buying} onClick={() => send('td-buy', { tower: pending, tile: picked })}>✓ วางตรงนี้</button>
          )}
          <button type="button" className="placement-back" disabled={buying} onClick={() => { setPending(null); setPicked(null) }}>← กลับ</button>
        </>
      ) : pickedTower ? (
        <>
          <span className="placement-hint">
            {towerType(pickedTower.type).name} {LEVEL_NAMES[pickedTower.level - 1]} · พลัง {view.build.shop[pickedTower.type].power[pickedTower.level - 1]}
          </span>
          {pickedTower.level < TD_MAX_LEVEL ? (
            <button
              type="button"
              className="placement-skip"
              disabled={buying || (state?.coins ?? 0) < view.build.shop[pickedTower.type].cost}
              onClick={() => send('td-upgrade', { tile: pickedTower.tile })}
            >
              ⬆ อัปเป็น {LEVEL_NAMES[pickedTower.level]} 🪙 {view.build.shop[pickedTower.type].cost} (พลัง {view.build.shop[pickedTower.type].power[pickedTower.level]})
            </button>
          ) : <span className="placement-hint">เลเวลสูงสุดแล้ว</span>}
          <button type="button" className="placement-back" onClick={() => setPicked(null)}>← กลับ</button>
        </>
      ) : (
        <>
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
                <span>
                  <span className="tower-name">{tower.name}</span>
                  <span className="tower-cost">🪙 {price.cost}</span>
                  <span className="tower-damage">พลัง {price.power[0]}</span>
                </span>
              </button>
            )
          })}
          <span className="placement-hint">ระลอกหน้าแรง {view.build.next_wave_power}<br />แตะป้อมเพื่ออัปเกรด</span>
        </>
      )}
      <button type="button" className="placement-skip is-wave" disabled={buying} onClick={sendWave}>Wave →</button>
    </div>
  )

  // ฉากเกมแค่ซ่อนไว้ตอนมีคำถาม ไม่ถอดออก ไม่งั้น Phaser ต้องโหลดใหม่ทุกข้อ
  return (
    <div className={landscape ? 'td-phone' : undefined}>
    {portrait && !keepPortrait && (
      <div className="td-rotate">
        <span>🔄</span>
        <strong>กรุณาหมุนจอเป็นแนวนอน</strong>
        <button type="button" onClick={() => setKeepPortrait(true)}>หมุนไม่ได้? เล่นแนวตั้งต่อ</button>
      </div>
    )}
    {view.name === 'question' && (
      <QuestionPage
        question={view.question}
        timeLeft={timeLeft}
        status={status}
        chips={chips}
        selected={selected}
        correct={correct}
        feedback={feedback}
        onAnswer={!selected && timeLeft > 0 ? answer : undefined}
      />
    )}
    <div className="td-field" hidden={view.name === 'question'}>
    {landscape && (
      <aside className="td-side">
        <span>🏰 {hp}</span>
        <span>🪙 {state?.coins ?? 0}</span>
        {clock && <span>⌛ {formatClock(gameLeft)}</span>}
        {state && <span>ระลอก {state.wave}/{state.total_waves}</span>}
        {state && <span>🗼 {state.power}</span>}
        {state && <span>⚔️ {state.dealt}</span>}
        {state && <span>⭐ {state.score}</span>}
      </aside>
    )}
    <LiveStage
      modeName="Tower Defense"
      scene={<TowerDefenseScene bridge={bridge} />}
      timeLeft={0}
      status={status}
      chips={chips}
      feedback={view.name === 'question' ? null : feedback}
      framed
      footer={!landscape && controls && (
        <div className="placement-layer is-compact">{controls}</div>
      )}
    >
      {view.name === 'loading' && (
        <div className="clear-layer">
          <div className="clear-card">
            <span className="clear-title">{started ? 'กำลังโหลดคำถาม...' : 'เข้าห้องแล้ว 🎉'}</span>
            {!started && <span className="clear-count">⏳ รอครูเริ่มเกม</span>}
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
    {landscape && <aside className="td-side">{controls}</aside>}
    </div>
    </div>
  )
}
