import { useEffect, useState, type ReactNode } from 'react'
import { useStageScale } from '../game/useStageScale'
import ClassicScene from '../game/scenes/ClassicScene'
import { assetUrl } from '../api/http'
import type { LiveQuestion } from '../api/rooms'
import Icon from '../components/Icon'

/** นับถอยหลังจากเวลาที่เหลือ (มิลลิวินาที) ตอนเปิดข้อ ส่วนการตัดสินว่าทันเวลาอยู่ที่ server */
export function useCountdown(durationMs: number, key: unknown): number {
  const [left, setLeft] = useState(0)
  useEffect(() => {
    const endsAt = Date.now() + durationMs
    const tick = () => setLeft(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)))
    tick()
    const timer = window.setInterval(tick, 250)
    return () => window.clearInterval(timer)
  }, [durationMs, key])
  return left
}

interface Props {
  /** ไม่ส่ง = ช่วงที่ไม่มีคำถาม (เลือกหีบ, เลือกเป้าหมาย) */
  question?: Pick<LiveQuestion, 'question_text' | 'image_url' | 'options' | 'time_limit'> & { question_order?: number }
  totalQuestions?: number
  timeLeft: number
  score?: number
  /** ข้อความมุมขวาบนแทนคะแนน */
  status?: ReactNode
  chips?: ReactNode[]
  selected?: string
  correct?: string
  /** ไม่ส่ง = ดูอย่างเดียว (หน้าครู) */
  onAnswer?: (optionKey: string) => void
  feedback?: { correct: boolean; text: string } | null
  avatar?: string
  modeName?: string
  /** ฉากหลัง ไม่ส่ง = ฉาก classic */
  scene?: ReactNode
  /** ชั้นที่วางทับฉาก */
  children?: ReactNode
  /** แยกแถบข้อมูลไว้บนฉาก และ footer ไว้ล่างฉาก ไม่ให้บังตัวเกม */
  framed?: boolean
  footer?: ReactNode
}

export default function LiveStage({
  question, totalQuestions, timeLeft, score, status, chips = [], selected, correct, onAnswer, feedback, avatar = '', modeName = 'Classic', scene: background, children, framed = false, footer,
}: Props) {
  const { containerRef, scale } = useStageScale()
  const image = assetUrl(question?.image_url)
  const scene = {
    classicMood: feedback ? (feedback.correct ? ('happy' as const) : ('sad' as const)) : ('neutral' as const),
    players: [{ id: 'me', name: '', avatar }],
    currentPlayerId: 'me',
  }

  const play = (
    <>
      {background ?? <ClassicScene state={scene} />}
      {question && (
        <div className="question-layer">
          <div className="question-card">
            <p className="question-text">{question.question_text}</p>
            {image && <img src={image} alt="ภาพประกอบคำถาม" style={{ maxHeight: 160, maxWidth: '100%' }} />}
          </div>
          <div className="answer-grid" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
            {question.options.map((option, index) => {
              const isCorrect = correct === option.option_key
              const isSelected = selected === option.option_key
              return (
                <button
                  key={option.option_key}
                  type="button"
                  className={`answer-btn accent-${index % 4}${isCorrect ? ' is-correct' : ''}${correct && isSelected && !isCorrect ? ' is-wrong' : ''}`}
                  style={selected && !isSelected && !isCorrect ? { opacity: 0.45 } : undefined}
                  disabled={!onAnswer}
                  onClick={() => onAnswer?.(option.option_key)}
                >
                  <span className="answer-badge">{option.option_key}</span>
                  <span className="answer-text">{option.option_text}</span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {children}
    </>
  )

  return (
    <div className={`game-stage${framed ? ' is-framed' : ''}`} ref={containerRef}>
      <div className={`game-world${framed ? ' is-framed' : ''}`} style={{ transform: `scale(${scale})` }}>
        <div className="game-hud">
          <div className="game-hud-bar">
            <span className="game-hud-mode">{modeName}</span>
            <span className={`game-hud-timer${question && timeLeft <= 5 ? ' is-low' : ''}`}>{question ? <><Icon name="timer" /> {timeLeft}s</> : ''}</span>
            <span className="game-hud-score">{status ?? (score === undefined ? '' : <><Icon name="star" /> {score}</>)}</span>
          </div>
          <div className="game-hud-progress">
            {question && <span style={{ width: `${(timeLeft / Math.max(1, question.time_limit)) * 100}%` }} />}
          </div>
          <div className="game-hud-chips">
            {question?.question_order !== undefined && (
              <span className="game-chip">ข้อ {question.question_order}{totalQuestions ? `/${totalQuestions}` : ''}</span>
            )}
            {chips.map((chip, index) => <span key={index} className="game-chip">{chip}</span>)}
          </div>
        </div>

        {framed ? <div className="stage-map">{play}</div> : play}
        {framed && <div className="stage-footer">{footer}</div>}

        {feedback && (
          <div className={`game-feedback${feedback.correct ? ' is-correct' : ' is-wrong'}`}>{feedback.text}</div>
        )}
      </div>
    </div>
  )
}
