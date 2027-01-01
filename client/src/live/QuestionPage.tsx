import { assetUrl } from '../api/http'
import type { LiveQuestion } from '../api/rooms'
import Icon from '../components/Icon'
import type { ReactNode } from 'react'

interface Props {
  question: Pick<LiveQuestion, 'question_text' | 'image_url' | 'options' | 'time_limit'>
  timeLeft: number
  /** ข้อความมุมขวาบน เช่น ทองและเวลาเกม */
  status: ReactNode
  /** ป้ายเล็กใต้แถบบน เช่น ข้อที่เท่าไร หรือเลือดบอส */
  chips?: ReactNode[]
  selected?: string
  /** ข้อที่ถูก ส่งมาเมื่อตอบผิดและครูเปิดเฉลยไว้ */
  correct?: string
  /** ไม่ส่ง = กดตอบไม่ได้แล้ว */
  onAnswer?: (optionKey: string) => void
  feedback?: { correct: boolean; text: string } | null
}

/** รูปทรงประจำตัวเลือก ใช้คู่กับสีของปุ่ม */
const SHAPES = ['▲', '◆', '●', '■']

/** หน้าตอบคำถามแบบเต็มหน้า ไม่ทับฉากเกม และไม่ย่อตามเวที ตัวหนังสือจึงอ่านได้บนจอเล็ก */
export default function QuestionPage({ question, timeLeft, status, chips = [], selected, correct, onAnswer, feedback }: Props) {
  const image = assetUrl(question.image_url)

  return (
    <div className="qp">
      <div className="qp-bar">
        <span className={`qp-timer${timeLeft <= 5 ? ' is-low' : ''}`}><Icon name="timer" /> {timeLeft}s</span>
        <span className="qp-status">{status}</span>
      </div>
      <div className="qp-progress">
        <span style={{ width: `${(timeLeft / Math.max(1, question.time_limit)) * 100}%` }} />
      </div>

      {chips.length > 0 && (
        <div className="qp-chips">
          {chips.map((chip, index) => <span key={index}>{chip}</span>)}
        </div>
      )}

      <div className="qp-question">
        <p>{question.question_text}</p>
        {image && <img src={image} alt="ภาพประกอบคำถาม" />}
      </div>

      {feedback && (
        <div className={`qp-feedback${feedback.correct ? ' is-correct' : ' is-wrong'}`}>{feedback.text}</div>
      )}

      <div className="qp-answers">
        {question.options.map((option, index) => {
          const isSelected = selected === option.option_key
          const revealed = correct === option.option_key
          const result = revealed || (isSelected && feedback?.correct) ? ' is-correct' : isSelected && feedback ? ' is-wrong' : ''
          return (
            <button
              key={option.option_key}
              type="button"
              className={`answer-btn accent-${index % 4}${result}`}
              style={selected && !isSelected && !revealed ? { opacity: 0.45 } : undefined}
              disabled={!onAnswer}
              onClick={() => onAnswer?.(option.option_key)}
            >
              <span className="answer-badge" data-key={option.option_key} aria-hidden="true">{SHAPES[index % 4]}</span>
              <span className="answer-text">{option.option_text}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
