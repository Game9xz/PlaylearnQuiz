import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { GAME_MODES } from '../data/mockData'
import { CHEST_REWARDS, type GameEngine } from './engine'
import { TD_LOCAL_PADS, TD_ROUND_SIZE, TD_TOWER_TYPES } from './towerDefense'
import type { EngineState, TowerTypeId } from './types'
import ClassicScene from './scenes/ClassicScene'
import RacingScene from './scenes/RacingScene'
import GoldQuestScene from './scenes/GoldQuestScene'
import CoopBossScene from './scenes/CoopBossScene'
import TowerDefenseScene from './scenes/TowerDefenseScene'

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F']

export function useStageScale(fill: boolean, stageHeight = 720) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })

  useLayoutEffect(() => {
    const element = containerRef.current
    if (!element) return
    const update = () => {
      const width = element.clientWidth
      const height = element.clientHeight
      if (fill) {
        // จอใหญ่: ย่อ/ขยายให้พอดีทั้งกว้างและสูง แล้วจัดกึ่งกลาง (letterbox)
        const next = Math.min(width / 1280, height / stageHeight)
        setScale(next)
        setOffset({ x: (width - 1280 * next) / 2, y: (height - stageHeight * next) / 2 })
      } else {
        setScale(width / 1280)
        setOffset({ x: 0, y: 0 })
      }
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [fill, stageHeight])

  return { containerRef, scale, offset }
}

export default function GameStage({ engine, state }: { engine: GameEngine; state: EngineState }) {
  const [isFullscreen, setIsFullscreen] = useState(false)
  const { containerRef, scale, offset } = useStageScale(isFullscreen)

  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) setIsFullscreen(false)
    }
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  useEffect(() => {
    if (!isFullscreen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.fullscreenElement) setIsFullscreen(false)
    }
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [isFullscreen])

  const toggleFullscreen = () => {
    const element = containerRef.current
    if (!element) return
    if (isFullscreen) {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
      setIsFullscreen(false)
      return
    }
    setIsFullscreen(true)
    const request = element.requestFullscreen?.bind(element)
    if (request) void request().catch(() => {})
  }

  const tdBridge = useMemo(() => ({
    getState: () => {
      const snapshot = engine.getSnapshot()
      return {
        ...snapshot,
        towers: snapshot.pads.flatMap((pad) => (pad.tower ? [{ tile: TD_LOCAL_PADS[pad.index], id: pad.tower, level: 1 }] : [])),
        highlight: snapshot.placement && snapshot.placement.step !== 'tower' ? TD_LOCAL_PADS : [],
        preview: null,
      }
    },
    onLeak: () => engine.reportLeak(),
    onTileTap: (tile: number) => {
      const index = TD_LOCAL_PADS.indexOf(tile)
      if (index >= 0) engine.chooseSlot(index)
    },
    onMonstersChange: (count: number) => engine.reportMonstersAlive(count),
  }), [engine])

  const modeName = GAME_MODES.find((mode) => mode.id === state.mode)?.name ?? 'Classic'
  const question = state.question
  const timeLimit = Math.max(1, question?.timeLimit ?? 1)

  return (
    <div className={`game-stage${isFullscreen ? ' is-fullscreen' : ''}`} ref={containerRef}>
      <div
        className="game-world"
        style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})` }}
      >
        {state.mode === 'classic' && <ClassicScene state={state} />}
        {state.mode === 'racing' && <RacingScene state={state} />}
        {state.mode === 'goldquest' && (
          <GoldQuestScene
            state={state}
            onPickChest={() => engine.pickChest(CHEST_REWARDS[Math.floor(Math.random() * CHEST_REWARDS.length)])}
          />
        )}
        {state.mode === 'coop-boss-battle' && <CoopBossScene state={state} />}
        {state.mode === 'tower-defense' && <TowerDefenseScene bridge={tdBridge} />}

        <div className="game-hud">
          <div className="game-hud-bar">
            <span className="game-hud-mode">{modeName}</span>
            <span className={`game-hud-timer${state.timeLeft <= 5 ? ' is-low' : ''}`}>
              ⏱ {state.timeLeft}s
            </span>
            <span className="game-hud-score">⭐ {state.score}</span>
          </div>
          <div className="game-hud-progress">
            <span style={{ width: `${(state.timeLeft / timeLimit) * 100}%` }} />
          </div>
          <div className="game-hud-chips">
            <span className="game-chip">ข้อ {Math.min(state.currentIndex + 1, state.totalQuestions)}/{state.totalQuestions}</span>
            {state.mode === 'goldquest' && <span className="game-chip gold">💰 {state.gold}</span>}
            {state.mode === 'racing' && <span className="game-chip">🏁 {Math.round(state.raceProgress)}%</span>}
            {state.mode === 'coop-boss-battle' && (
              <>
                <span className="game-chip boss">🐉 บอส {state.bossHp}/{state.bossMaxHp}</span>
                <span className="game-chip">❤️ ทีม {state.teamHp}</span>
              </>
            )}
            {state.mode === 'tower-defense' && (
              <>
                <span className="game-chip">🏰 ฐาน {state.baseHp}</span>
                <span className="game-chip gold">🪙 {state.towerCoins}</span>
                <span className="game-chip">🗼 {state.towerCount}</span>
                <span className="game-chip">👾 มอน {state.monstersAlive}</span>
                {!state.awaitingClear && (
                  <span className="game-chip">
                    อีก {TD_ROUND_SIZE - (state.currentIndex % TD_ROUND_SIZE)} ข้อ → 🪙
                  </span>
                )}
              </>
            )}
          </div>
        </div>

        {state.placement ? (
          <PlacementOverlay engine={engine} state={state} />
        ) : state.chestPhase ? null : (
          question && <QuestionOverlay engine={engine} state={state} />
        )}

        {state.awaitingClear && (
          <div className="clear-layer">
            <div className="clear-card">
              <span className="clear-title">🌀 เคลียร์มอนที่เหลือ!</span>
              <span className="clear-count">เหลืออีก {state.monstersAlive} ตัว</span>
            </div>
          </div>
        )}

        {state.feedback && (
          <div className={`game-feedback${state.feedback.correct ? ' is-correct' : ' is-wrong'}`}>
            {state.feedback.text}
          </div>
        )}
      </div>

      <button
        type="button"
        className="game-fullscreen-btn"
        onClick={toggleFullscreen}
        aria-label={isFullscreen ? 'ออกจากจอใหญ่' : 'ขยายเป็นจอใหญ่'}
        title={isFullscreen ? 'ออกจากจอใหญ่' : 'ขยายเป็นจอใหญ่'}
      >
        {isFullscreen ? '✕' : '⛶'}
      </button>
    </div>
  )
}

function QuestionOverlay({
  engine,
  state,
}: {
  engine: GameEngine
  state: EngineState
}) {
  const question = state.question
  const [typed, setTyped] = useState('')
  const answered = state.answered

  useEffect(() => {
    setTyped('')
  }, [state.currentIndex, question?.id])

  if (!question) return null
  const isFillBlank = question.type === 'fill-blank'
  const columns = Math.min(Math.max(question.answers.length, 1), 4)

  return (
    <div className="question-layer">
      <div className="question-card">
        <span className="question-progress">ข้อ {state.currentIndex + 1} / {state.totalQuestions}</span>
        <p className="question-text">{question.text}</p>
      </div>

      {isFillBlank ? (
        <div className="question-textarea">
          <input
            className="question-input"
            value={typed}
            placeholder="พิมพ์คำตอบแล้วกด Enter"
            disabled={answered}
            onChange={(event) => setTyped(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && typed.trim()) engine.submitAnswer(-1, typed)
            }}
          />
          <button
            type="button"
            className="question-submit"
            disabled={answered || !typed.trim()}
            onClick={() => engine.submitAnswer(-1, typed)}
          >
            ส่งคำตอบ
          </button>
        </div>
      ) : (
        <div
          className="answer-grid"
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {question.answers.map((answer, index) => {
            const isCorrect = answer.correct
            const isSelected = state.reveal?.selectedIndex === index
            const showState = answered && (isCorrect || isSelected)
            return (
              <button
                key={answer.id}
                type="button"
                className={`answer-btn accent-${index % 4}${showState ? ' is-correct' : ''}${answered && isSelected && !isCorrect ? ' is-wrong' : ''}`}
                disabled={answered}
                onClick={() => engine.submitAnswer(index)}
              >
                <span className="answer-badge">{LETTERS[index] ?? index + 1}</span>
                <span className="answer-text">{answer.text}</span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function PlacementOverlay({ engine, state }: { engine: GameEngine; state: EngineState }) {
  const placement = state.placement
  if (!placement) return null

  const chooseType = (id: TowerTypeId) => engine.chooseTowerType(id)

  return (
    <div className="placement-layer">
      <div className="placement-card">
        <div className="placement-head">
          <h3 className="placement-title">
            {placement.step === 'tower' ? 'สร้างป้อม' : 'เลือกจุดวางป้อม'} · เหรียญ 🪙 {state.towerCoins}
          </h3>
          <span className={`placement-timer${state.placementTimeLeft <= 5 ? ' is-low' : ''}`}>
            ⏳ {state.placementTimeLeft}s
          </span>
        </div>
        {state.towerCoins <= 0 && (
          <p className="placement-hint">ยังไม่มีเหรียญ — ตอบคำถามข้อถัดไปให้ถูกเพื่อสะสมเหรียญ</p>
        )}
        {placement.step === 'tower' ? (
          <>
            <div className="tower-shop">
              {TD_TOWER_TYPES.map((tower) => (
                <button
                  key={tower.id}
                  type="button"
                  className="tower-option"
                  disabled={state.towerCoins < tower.cost}
                  onClick={() => chooseType(tower.id)}
                >
                  <img src={tower.sprite} alt="" />
                  <span className="tower-name">{tower.name}</span>
                  <span className="tower-cost">🪙 {tower.cost}</span>
                  <span className="tower-damage">ดาเมจ {tower.damage}</span>
                </button>
              ))}
            </div>
            <button type="button" className="placement-skip" onClick={() => engine.continuePlacement()}>
              ไปต่อ → Wave
            </button>
          </>
        ) : (
          <>
            <p className="placement-hint">แตะช่องที่สว่างเพื่อวางป้อม (วางได้หลายจุด) · แตะป้อมเดิมเพื่อขายคืนครึ่งราคา</p>
            <div className="placement-actions">
              <button type="button" className="placement-back" onClick={() => engine.backPlacement()}>← กลับไปเลือกรูปแบบ</button>
              <button type="button" className="placement-skip" onClick={() => engine.continuePlacement()}>ไปต่อ → Wave</button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
